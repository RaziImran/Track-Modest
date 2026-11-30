// §21 AI service layer — tests for generate(). All deps are mocked.
import { describe, it, expect, vi, afterEach } from "vitest";
import { z } from "zod";
import { generate, type AIRequest, type AIServiceDeps } from "./service.js";

function makeDeps(overrides: Partial<AIServiceDeps> = {}): AIServiceDeps {
  return {
    getCompanionConfig: vi.fn().mockResolvedValue({
      dailyGuildLimit: 300,
      perUserDailyLimit: 30,
    }),
    getUserGlobal: vi.fn().mockResolvedValue({
      aiDataConsent: true,
      blockedFromAI: false,
    }),
    redisIncr: vi.fn().mockResolvedValue(1),
    redisGet: vi.fn().mockResolvedValue(null),
    redisSet: vi.fn().mockResolvedValue(undefined),
    redisDel: vi.fn().mockResolvedValue(undefined),
    isOutputBlocked: vi.fn().mockResolvedValue(false),
    recordAIUsage: vi.fn().mockResolvedValue(undefined),
    generateContent: vi.fn().mockResolvedValue({
      text: "hello world",
      usageMetadata: { inputTokens: 10, outputTokens: 5 },
    }),
    callTool: vi.fn().mockResolvedValue({ result: "ok" }),
    ...overrides,
  } as AIServiceDeps;
}

const baseReq: AIRequest = {
  feature: "chat",
  guildId: "g1",
  userId: "u1",
  model: "chat",
  system: "You are a helpful bot.",
  contents: [{ type: "text", text: "hi" }],
};

afterEach(() => {
  delete process.env["AI_MODEL_CHAT"];
  delete process.env["AI_MODEL_FAST"];
  delete process.env["AI_MODEL_VISION"];
  delete process.env["AI_RPM"];
  delete process.env["AI_GLOBAL_DAILY_REQUEST_LIMIT"];
  delete process.env["GEMINI_API_KEY"];
});

describe("generate()", () => {
  it("happy path returns ok text usage and records usage + cooldown", async () => {
    const deps = makeDeps();
    const res = await generate(deps, baseReq);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.text).toBe("hello world");
      expect(res.usage).toEqual({ inputTokens: 10, outputTokens: 5 });
    }
    expect(deps.recordAIUsage).toHaveBeenCalledWith({
      guildId: "g1",
      userId: "u1",
      feature: "chat",
      model: "chat",
      inputTokens: 10,
      outputTokens: 5,
    });
    expect(deps.redisSet).toHaveBeenCalledWith("cd:ai:g1:u1", "1", 8);
    expect(deps.redisDel).toHaveBeenCalledWith("ai:breaker:g1");
  });

  it("consent not given → blocked, no model call", async () => {
    const deps = makeDeps({
      getUserGlobal: vi.fn().mockResolvedValue({
        aiDataConsent: false,
        blockedFromAI: false,
      }),
    });
    const res = await generate(deps, baseReq);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.reason).toBe("blocked");
    }
    expect(deps.generateContent).not.toHaveBeenCalled();
  });

  it("user blocked from AI → blocked", async () => {
    const deps = makeDeps({
      getUserGlobal: vi.fn().mockResolvedValue({
        aiDataConsent: true,
        blockedFromAI: true,
      }),
    });
    const res = await generate(deps, baseReq);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toBe("blocked");
    expect(deps.generateContent).not.toHaveBeenCalled();
  });

  it("no userId skips consent check", async () => {
    const deps = makeDeps();
    await generate(deps, { ...baseReq, userId: undefined });
    expect(deps.getUserGlobal).not.toHaveBeenCalled();
    expect(deps.generateContent).toHaveBeenCalled();
  });

  it("cooldown active → rate_limited", async () => {
    const deps = makeDeps({
      redisGet: vi.fn().mockResolvedValue("1"),
    });
    const res = await generate(deps, baseReq);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toBe("rate_limited");
    expect(deps.generateContent).not.toHaveBeenCalled();
  });

  it("global RPM exceeded → rate_limited", async () => {
    const deps = makeDeps({
      redisIncr: vi.fn().mockResolvedValue(100),
    });
    const res = await generate(deps, { ...baseReq });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toBe("rate_limited");
  });

  it("guild daily budget exceeded → budget", async () => {
    const deps = makeDeps({
      redisIncr: vi.fn().mockResolvedValue(2),
      getCompanionConfig: vi.fn().mockResolvedValue({
        dailyGuildLimit: 1,
        perUserDailyLimit: 30,
      }),
    });
    const res = await generate(deps, baseReq);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.reason).toBe("budget");
      expect(res.userMessage).toContain("out of energy");
    }
  });

  it("user daily budget exceeded → budget", async () => {
    const deps = makeDeps({
      redisIncr: vi.fn().mockResolvedValue(2),
      getCompanionConfig: vi.fn().mockResolvedValue({
        dailyGuildLimit: 300,
        perUserDailyLimit: 1,
      }),
    });
    const res = await generate(deps, baseReq);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toBe("budget");
  });

  it("circuit breaker open → rate_limited", async () => {
    const deps = makeDeps({
      redisGet: vi.fn().mockResolvedValue("locked"),
    });
    const res = await generate(deps, baseReq);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toBe("rate_limited");
    expect(deps.generateContent).not.toHaveBeenCalled();
  });

  it("429 from model opens breaker and returns rate_limited", async () => {
    const deps = makeDeps({
      generateContent: vi.fn().mockRejectedValue({ status: 429 }),
    });
    const res = await generate(deps, baseReq);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toBe("rate_limited");
    expect(deps.redisSet).toHaveBeenCalledWith("ai:breaker:g1", "1", 60);
  });

  it("5xx is retried once then succeeds", async () => {
    const deps = makeDeps({
      generateContent: vi
        .fn()
        .mockRejectedValueOnce({ status: 500 })
        .mockResolvedValueOnce({ text: "recovered" }),
    });
    const res = await generate(deps, baseReq);
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.text).toBe("recovered");
    expect(deps.generateContent).toHaveBeenCalledTimes(2);
  });

  it("non-retryable error → error", async () => {
    const deps = makeDeps({
      generateContent: vi.fn().mockRejectedValue(new Error("boom")),
    });
    // Error without status is treated as retryable (network) → retried, then throws again → error path
    const res = await generate(deps, baseReq);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toBe("error");
    expect(deps.generateContent).toHaveBeenCalledTimes(2);
  });

  it("JSON validation success → json set", async () => {
    const schema = z.object({ answer: z.string() });
    const deps = makeDeps({
      generateContent: vi.fn().mockResolvedValue({
        text: '{"answer":"yes"}',
        usageMetadata: { inputTokens: 1, outputTokens: 1 },
      }),
    });
    const res = await generate(deps, { ...baseReq, jsonSchema: schema });
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.json).toEqual({ answer: "yes" });
    expect(deps.generateContent).toHaveBeenCalledTimes(1);
  });

  it("JSON validation fails then retry succeeds → json set", async () => {
    const schema = z.object({ answer: z.string() });
    const deps = makeDeps({
      generateContent: vi
        .fn()
        .mockResolvedValueOnce({ text: "not json" })
        .mockResolvedValueOnce({ text: '{"answer":"ok"}' }),
    });
    const res = await generate(deps, { ...baseReq, jsonSchema: schema });
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.json).toEqual({ answer: "ok" });
    expect(deps.generateContent).toHaveBeenCalledTimes(2);
  });

  it("JSON validation fails twice → error", async () => {
    const schema = z.object({ answer: z.string() });
    const deps = makeDeps({
      generateContent: vi.fn().mockResolvedValue({ text: "not json" }),
    });
    const res = await generate(deps, { ...baseReq, jsonSchema: schema });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toBe("error");
    expect(deps.generateContent).toHaveBeenCalledTimes(2);
  });

  it("output blocked → safe fallback", async () => {
    const deps = makeDeps({
      isOutputBlocked: vi.fn().mockResolvedValue(true),
      generateContent: vi.fn().mockResolvedValue({
        text: "bad stuff here",
        usageMetadata: { inputTokens: 1, outputTokens: 1 },
      }),
    });
    const res = await generate(deps, baseReq);
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.text).toBe("I'd rather not say that 😅");
  });

  it("mentions stripped from output", async () => {
    const deps = makeDeps({
      generateContent: vi.fn().mockResolvedValue({
        text: "Hello <@123456789> and @everyone",
        usageMetadata: { inputTokens: 1, outputTokens: 1 },
      }),
    });
    const res = await generate(deps, baseReq);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.text).not.toContain("<@123456789>");
      expect(res.text).not.toContain("@everyone");
    }
  });

  it("input sanitation strips @everyone/@here and truncates", async () => {
    const deps = makeDeps();
    const long = "a".repeat(5000);
    await generate(deps, {
      ...baseReq,
      contents: [{ type: "text", text: "hi @everyone @here " + long }],
    });
    const call = (deps.generateContent as any).mock.calls[0][0];
    const contents = call.contents as { text?: string }[];
    expect(contents[0]!.text).not.toContain("@everyone");
    expect(contents[0]!.text).not.toContain("@here");
    expect(contents[0]!.text!.length).toBeLessThanOrEqual(2000);
  });

  it("model id is read from env (not hard-coded)", async () => {
    process.env["AI_MODEL_CHAT"] = "gemini-2.5-flash";
    const deps = makeDeps();
    await generate(deps, baseReq);
    const call = (deps.generateContent as any).mock.calls[0][0];
    expect(call.model).toBe("gemini-2.5-flash");
  });

  it("tool calls are executed and results fed back", async () => {
    const deps = makeDeps({
      generateContent: vi
        .fn()
        .mockResolvedValueOnce({
          text: "Let me check that for you.",
          functionCalls: [{ name: "getServerInfo", args: {} }],
          usageMetadata: { inputTokens: 10, outputTokens: 5 },
        })
        .mockResolvedValueOnce({
          text: "The server is called Test Guild.",
          usageMetadata: { inputTokens: 5, outputTokens: 8 },
        }),
      callTool: vi.fn().mockResolvedValue({ name: "Test Guild", memberCount: 100 }),
    });
    const res = await generate(deps, { ...baseReq, tools: [{ name: "getServerInfo", description: "d", parameters: z.object({}) }] });
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.text).toBe("The server is called Test Guild.");
    expect(deps.callTool).toHaveBeenCalledWith({
      name: "getServerInfo",
      args: {},
      guildId: "g1",
      userId: "u1",
    });
    // generateContent called twice: once for tool call, once for follow-up
    expect(deps.generateContent).toHaveBeenCalledTimes(2);
  });

  it("default generateContent is exported", async () => {
    const { createDefaultGenerateContent } = await import("./service.js");
    expect(typeof createDefaultGenerateContent).toBe("function");
  });
});
