import { describe, it, expect, vi } from "vitest";
import type { SettingKey } from "@modest/config-engine";
import {
  buildSystemPrompt,
  parseConfigAssistantRequest,
  validateChanges,
  buildDiffPreview,
  applyConfigChanges,
  type ConfigChange,
  type ConfigAssistantAiDeps,
  type ConfigAssistantPrisma,
  type CurrentValue,
} from "./config-assistant.js";

const settingKeys = ["automod.links.mode", "automod.caps.maxPercent", "automod.spam.maxMessages"] as SettingKey[];
const schemas: Record<string, unknown[]> = {
  "automod.links.mode": ["allow", "allowlist", "block"],
  "automod.caps.maxPercent": ["off", 80, 70, 60],
  "automod.spam.maxMessages": [10, 7, 5, 4],
};
const channelNames = { c1: "media", c2: "general" };
const roleNames = { r1: "Moderators" };

function makeChange(overrides: Partial<ConfigChange> = {}): ConfigChange {
  return { path: "automod.links.mode", value: "allowlist", scope: "guild", ...overrides };
}

function makeGenerate(response: {
  ok: boolean;
  json?: unknown;
  text?: string;
  userMessage?: string;
}): ConfigAssistantAiDeps["generate"] {
  return vi.fn().mockResolvedValue(response);
}

describe("buildSystemPrompt", () => {
  it("lists every setting key with its allowed values", () => {
    const prompt = buildSystemPrompt(settingKeys, schemas, channelNames, roleNames);
    expect(prompt).toContain("automod.links.mode");
    expect(prompt).toContain(JSON.stringify(["allow", "allowlist", "block"]));
    expect(prompt).toContain("automod.caps.maxPercent");
  });

  it("lists guild channel and role names", () => {
    const prompt = buildSystemPrompt(settingKeys, schemas, channelNames, roleNames);
    expect(prompt).toContain("c1: #media");
    expect(prompt).toContain("c2: #general");
    expect(prompt).toContain("r1: @Moderators");
  });

  it("returns a non-empty string", () => {
    expect(typeof buildSystemPrompt(settingKeys, schemas, channelNames, roleNames)).toBe("string");
  });
});

describe("parseConfigAssistantRequest", () => {
  it("returns the changes and explanation from a successful AI response", async () => {
    const generate = makeGenerate({
      ok: true,
      json: {
        changes: [
          { path: "automod.links.mode", value: "allowlist", scope: "channel", channelId: "c1" },
          { path: "automod.caps.maxPercent", value: 70, scope: "guild" },
        ],
        explanation: "Blocked non-YouTube links in #media and tightened caps.",
      },
    });
    const deps: ConfigAssistantAiDeps = { generate };

    const result = await parseConfigAssistantRequest(deps, "g1", "u1", "Block links except YouTube in #media", settingKeys, schemas, channelNames, roleNames);

    expect(generate).toHaveBeenCalledWith({
      feature: "assistant",
      guildId: "g1",
      userId: "u1",
      system: expect.any(String),
      contents: [{ type: "text", text: "Block links except YouTube in #media" }],
      jsonSchema: expect.anything(),
    });
    expect(result.errors).toEqual([]);
    expect(result.explanation).toContain("Blocked non-YouTube links");
    expect(result.changes).toEqual([
      { path: "automod.links.mode", value: "allowlist", scope: "channel", channelId: "c1" },
      { path: "automod.caps.maxPercent", value: 70, scope: "guild" },
    ]);
  });

  it("parses a JSON-string response", async () => {
    const generate = makeGenerate({
      ok: true,
      text: JSON.stringify({
        changes: [{ path: "automod.spam.maxMessages", value: 5, scope: "guild" }],
        explanation: "Tightened spam limit.",
      }),
    });
    const result = await parseConfigAssistantRequest({ generate }, "g1", "u1", "x", settingKeys, schemas, channelNames, roleNames);
    expect(result.changes).toEqual([{ path: "automod.spam.maxMessages", value: 5, scope: "guild" }]);
    expect(result.errors).toEqual([]);
  });

  it("returns errors when the AI call fails", async () => {
    const generate = makeGenerate({ ok: false, userMessage: "I am rate-limited." });
    const result = await parseConfigAssistantRequest({ generate }, "g1", "u1", "x", settingKeys, schemas, channelNames, roleNames);
    expect(result.changes).toEqual([]);
    expect(result.errors).toEqual(["I am rate-limited."]);
  });

  it("returns an error when the AI returns invalid JSON", async () => {
    const generate = makeGenerate({ ok: true, text: "not json" });
    const result = await parseConfigAssistantRequest({ generate }, "g1", "u1", "x", settingKeys, schemas, channelNames, roleNames);
    expect(result.changes).toEqual([]);
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it("drops malformed change entries from a valid response", async () => {
    const generate = makeGenerate({
      ok: true,
      json: {
        changes: [
          { path: "automod.links.mode", value: "allowlist", scope: "channel", channelId: "c1" },
          { path: 123, value: "x", scope: "guild" }, // bad path
          { path: "automod.caps.maxPercent", value: 70, scope: "moon" }, // bad scope
          { value: "x", scope: "guild" }, // missing path
        ],
        explanation: "e",
      },
    });
    const result = await parseConfigAssistantRequest({ generate }, "g1", "u1", "x", settingKeys, schemas, channelNames, roleNames);
    expect(result.changes).toEqual([
      { path: "automod.links.mode", value: "allowlist", scope: "channel", channelId: "c1" },
    ]);
  });
});

describe("validateChanges", () => {
  it("accepts changes with allowed values", () => {
    const result = validateChanges([
      makeChange({ value: "allowlist" }),
      makeChange({ path: "automod.caps.maxPercent", value: 70 }),
    ]);
    expect(result.valid).toHaveLength(2);
    expect(result.invalid).toEqual([]);
  });

  it("rejects values not in AllowedSettingValues", () => {
    const result = validateChanges([
      makeChange({ path: "automod.links.mode", value: "maybe" }), // not allowed
      makeChange({ path: "automod.caps.maxPercent", value: 99 }), // not allowed
    ]);
    expect(result.valid).toEqual([]);
    expect(result.invalid).toHaveLength(2);
    expect(result.invalid[0]!.error).toContain("automod.links.mode");
  });

  it("rejects unknown setting keys", () => {
    const result = validateChanges([makeChange({ path: "nonexistent.setting", value: 1 })]);
    expect(result.valid).toEqual([]);
    expect(result.invalid).toHaveLength(1);
    expect(result.invalid[0]!.error).toContain("Unknown setting key");
  });
});

describe("buildDiffPreview", () => {
  it("produces guild-wide diff lines with old and new values", () => {
    const changes = [makeChange({ path: "automod.caps.maxPercent", value: 70, scope: "guild" })];
    const currentValues: Record<string, CurrentValue> = {
      "automod.caps.maxPercent": { current: 80 },
    };
    const lines = buildDiffPreview(changes, currentValues);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("`automod.caps.maxPercent` guild-wide: 80 → 70");
  });

  it("produces channel-scoped diff lines with the channel name", () => {
    const changes = [makeChange({ value: "allowlist", scope: "channel", channelId: "c1" })];
    const currentValues: Record<string, CurrentValue> = {
      "automod.links.mode": { current: "allow", channelId: "c1", channelName: "media" },
    };
    const lines = buildDiffPreview(changes, currentValues);
    expect(lines[0]).toContain("`automod.links.mode` in #media: allow → allowlist");
  });

  it("handles unset old values and falls back to channel id", () => {
    const changes = [makeChange({ value: "block", scope: "channel", channelId: "c2" })];
    const currentValues: Record<string, CurrentValue> = {
      "automod.links.mode": { current: undefined, channelId: "c2" },
    };
    const lines = buildDiffPreview(changes, currentValues);
    expect(lines[0]).toContain("in #c2: unset → block");
  });

  it("returns an empty array for no changes", () => {
    expect(buildDiffPreview([], {})).toEqual([]);
  });
});

describe("applyConfigChanges", () => {
  function makePrisma(overrides: Record<string, unknown> = {}, channelOverrides: Record<string, unknown> = {}) {
    const history: unknown[] = [];
    const create = vi.fn().mockImplementation(async (args: { data: unknown }) => {
      history.push(args.data);
      return { id: 1 };
    });
    return {
      guildConfig: {
        findUnique: vi.fn().mockResolvedValue({ overrides, channelOverrides }),
        upsert: vi.fn().mockResolvedValue(undefined),
      },
      configHistory: { create },
      _history: history,
    } as unknown as ConfigAssistantPrisma & {
      configHistory: { create: any };
    };
  }

  it("writes guild-wide overrides and ConfigHistory rows with source assistant", async () => {
    const prisma = makePrisma();
    const changes = [
      makeChange({ value: 70, scope: "guild" }),
      makeChange({ path: "automod.spam.maxMessages", value: 5, scope: "guild" }),
    ];
    const result = await applyConfigChanges(changes, "g1", "u1", prisma);

    expect(result.applied).toBe(2);
    expect(result.appliedPaths).toEqual(["automod.links.mode", "automod.spam.maxMessages"]);
    expect(prisma.guildConfig.upsert).toHaveBeenCalledTimes(1);
    expect(prisma.configHistory.create).toHaveBeenCalledTimes(2);
    for (const call of prisma.configHistory.create.mock.calls) {
      expect((call[0] as { data: { source: string } }).data.source).toBe("assistant");
    }
    const paths = (prisma.configHistory.create.mock.calls as Array<{ [0]: { data: { path: string } } }>).map((c) => c[0].data.path);
    expect(paths).toEqual(["automod.links.mode", "automod.spam.maxMessages"]);
    // oldValue was undefined (no prior override) so it should not be written
    for (const call of prisma.configHistory.create.mock.calls) {
      expect((call[0] as { data: { oldValue?: unknown } }).data.oldValue).toBeUndefined();
    }
  });

  it("records old and new values for channel-scoped changes", async () => {
    const prisma = makePrisma({}, { c1: { settings: { "automod.links.mode": "allow" } } });
    const changes = [makeChange({ value: "allowlist", scope: "channel", channelId: "c1" })];
    await applyConfigChanges(changes, "g1", "u1", prisma);

    const data = (prisma.configHistory.create.mock.calls[0] as { [0]: { data: unknown } })[0].data as {
      path: string;
      oldValue: unknown;
      newValue: unknown;
      source: string;
    };
    expect(data.path).toBe("automod.links.mode");
    expect(data.oldValue).toBe("allow");
    expect(data.newValue).toBe("allowlist");
    expect(data.source).toBe("assistant");
    expect(prisma.guildConfig.upsert).toHaveBeenCalledWith({
      where: { guildId: "g1" },
      update: expect.objectContaining({ channelOverrides: expect.anything() }),
      create: expect.objectContaining({ guildId: "g1" }),
    });
  });

  it("does not apply invalid changes (caller filters via validateChanges)", async () => {
    const prisma = makePrisma();
    const mixed = [
      makeChange({ path: "automod.caps.maxPercent", value: 70 }), // valid
      makeChange({ path: "automod.links.mode", value: "nope" }), // invalid value
    ];
    const validation = validateChanges(mixed);
    expect(validation.valid).toHaveLength(1);
    expect(validation.invalid).toHaveLength(1);

    const result = await applyConfigChanges(validation.valid, "g1", "u1", prisma);
    expect(result.applied).toBe(1);
    const paths = (prisma.configHistory.create.mock.calls as Array<{ [0]: { data: { path: string } } }>).map((c) => c[0].data.path);
    expect(paths).toEqual(["automod.caps.maxPercent"]);
  });
});
