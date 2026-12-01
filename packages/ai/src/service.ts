// §21 AI service layer — pure wrapper around Gemini (NO discord.js imports).
// @google/genai is imported only in this package (lint rule: every AI call
// goes through generate()).
import type { ZodSchema } from "zod";
import type { ContentListUnion } from "@google/genai";

// ───────────────────────────── types ─────────────────────────────

export type AIFeature =
  | "chat"
  | "file"
  | "moderation"
  | "assistant"
  | "quest"
  | "memory"
  | "trivia"
  | "summary"
  | "copilot";

export type AIModel = "chat" | "fast" | "vision";

export interface AIContent {
  type: "text" | "image" | "file";
  text?: string;
  mimeType?: string;
  data?: string; // base64-encoded binary
}

export interface ReadOnlyTool {
  name: string;
  description: string;
  parameters: ZodSchema;
}

export interface AIRequest {
  feature: AIFeature;
  guildId?: string;
  userId?: string;
  model: AIModel;
  system: string;
  contents: AIContent[];
  jsonSchema?: ZodSchema;
  maxOutputTokens?: number;
  temperature?: number;
  tools?: ReadOnlyTool[];
}

export interface AIUsage {
  inputTokens: number;
  outputTokens: number;
}

export interface AIResultOk {
  ok: true;
  text: string;
  json?: unknown;
  usage: AIUsage;
}
export interface AIResultErr {
  ok: false;
  reason: "budget" | "rate_limited" | "blocked" | "error";
  userMessage: string;
}
export type AIResult = AIResultOk | AIResultErr;

// ───────────────────────────── injectable deps (tests mock all of these) ─────────────────────────────

export interface CompanionConfigLike {
  dailyGuildLimit: number;
  perUserDailyLimit: number;
}

export interface UserGlobalLike {
  aiDataConsent: boolean;
  blockedFromAI: boolean;
}

export interface GeminiCallInput {
  model: string;
  contents: unknown;
  systemInstruction?: string;
  maxOutputTokens?: number;
  temperature?: number;
  responseMimeType?: "application/json" | undefined;
  tools?: ReadOnlyTool[];
}

export interface GeminiCallOutput {
  text: string;
  functionCalls?: Array<{ name: string; args: unknown }>;
  usageMetadata?: { inputTokens?: number; outputTokens?: number };
}

export interface AIServiceDeps {
  getCompanionConfig: (guildId: string) => Promise<CompanionConfigLike | null>;
  getUserGlobal: (userId: string) => Promise<UserGlobalLike | null>;
  /** Increment a sliding-window counter, return the new value. */
  redisIncr: (key: string, ttlSec: number) => Promise<number>;
  /** Get a key; non-null means present (used for cooldown / breaker lockout). */
  redisGet: (key: string) => Promise<string | null>;
  redisSet: (key: string, value: string, ttlSec: number) => Promise<void>;
  redisDel: (key: string) => Promise<void>;
  /** True if output should be replaced with a safe fallback (wired to AutoMod later). */
  isOutputBlocked: (text: string, guildId?: string) => Promise<boolean>;
  recordAIUsage: (input: {
    guildId?: string;
    userId?: string;
    feature: string;
    model: string;
    inputTokens: number;
    outputTokens: number;
  }) => Promise<void>;
  generateContent: (input: GeminiCallInput) => Promise<GeminiCallOutput>;
  /** Execute a read-only tool function call from the model. */
  callTool: (input: { name: string; args: unknown; guildId: string; userId: string }) => Promise<unknown>;
}

// ───────────────────────────── constants ─────────────────────────────

const CHAT_MAX_CHARS = 2000;
const COOLDOWN_SEC = 8;
const BREAKER_LOCKOUT_SEC = 60;
const RETRY_DELAY_MS = 1000;
const CALL_TIMEOUT_MS = 20_000;
const DEFAULT_GUILD_DAILY_LIMIT = 300;
const DEFAULT_USER_DAILY_LIMIT = 30;
const DEFAULT_GLOBAL_DAILY_LIMIT = 1_000;
const DEFAULT_RPM = 60;

const SAFE_FALLBACK = "I'd rather not say that 😅";

const MENTION_RE = /<@[!&]?\d+>|<@&\d+>|@everyone|@here/g;

function envInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

function todayKey(): string {
  return new Date().toISOString().slice(0, 10); // UTC YYYY-MM-DD
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => globalThis.setTimeout(resolve, ms));
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof globalThis.setTimeout>;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = globalThis.setTimeout(() => reject(new Error("timeout")), ms);
  });
  return Promise.race([promise, timeout]).finally(() => globalThis.clearTimeout(timer));
}

function isRateLimitError(err: unknown): boolean {
  if (err && typeof err === "object" && "status" in err) {
    return (err as { status?: number }).status === 429;
  }
  const msg = err instanceof Error ? err.message : String(err);
  return /429|rate.?limit|too.?many/i.test(msg);
}

function isRetryableError(err: unknown): boolean {
  // 429 and 5xx / network errors are retried once; anything else is not.
  if (err && typeof err === "object" && "status" in err) {
    const status = (err as { status?: number }).status;
    return status === 429 || (status !== undefined && status >= 500);
  }
  return true;
}

// ───────────────────────────── input sanitation (§21.3 step 3) ─────────────────────────────

function sanitizeText(text: string): string {
  return text.replace(/@everyone/g, "@\u200beveryone").replace(/@here/g, "@\u200bhere");
}

function sanitizeContents(contents: AIContent[]): AIContent[] {
  return contents.map((c) => ({
    ...c,
    text: c.text ? sanitizeText(c.text).slice(0, CHAT_MAX_CHARS) : undefined,
  }));
}

// ───────────────────────────── output safety (§21.3 step 7, 8) ─────────────────────────────

function stripMentions(text: string): string {
  return text.replace(MENTION_RE, "");
}

function budgetExceeded(scope: string, limit: number): AIResultErr {
  return {
    ok: false,
    reason: "budget",
    userMessage: `I'm out of energy for today 😴 — I'll be back tomorrow! (${scope} limit: ${limit})`,
  };
}

// ───────────────────────────── model call (§21.3 step 4) ─────────────────────────────

function modelId(model: AIModel): string {
  const envName = { chat: "AI_MODEL_CHAT", fast: "AI_MODEL_FAST", vision: "AI_MODEL_VISION" }[model];
  return process.env[envName] ?? model;
}

async function callWithRetry(
  deps: AIServiceDeps,
  req: AIRequest,
  contents: AIContent[],
): Promise<GeminiCallOutput> {
  const input: GeminiCallInput = {
    model: modelId(req.model),
    contents,
    systemInstruction: req.system,
    maxOutputTokens: req.maxOutputTokens,
    temperature: req.temperature,
    responseMimeType: req.jsonSchema ? "application/json" : undefined,
  };
  try {
    return await withTimeout(deps.generateContent(input), CALL_TIMEOUT_MS);
  } catch (err) {
    if (!isRetryableError(err)) throw err;
    await sleep(RETRY_DELAY_MS);
    return await withTimeout(deps.generateContent(input), CALL_TIMEOUT_MS);
  }
}

// ───────────────────────────── JSON validation (§21.3 step 6) ─────────────────────────────

function validateJson(
  text: string,
  schema: ZodSchema,
): { ok: true; value: unknown } | { ok: false } {
  try {
    const parsed = JSON.parse(text);
    const result = schema.safeParse(parsed);
    if (!result.success) return { ok: false };
    return { ok: true, value: result.data };
  } catch {
    return { ok: false };
  }
}

// ───────────────────────────── generate (§21.3 steps 1–9) ─────────────────────────────

export async function generate(deps: AIServiceDeps, req: AIRequest): Promise<AIResult> {
  const today = todayKey();

  // 1. Consent check (§21.3 step 1, §21.6)
  if (req.userId) {
    const ug = await deps.getUserGlobal(req.userId);
    if (!ug || !ug.aiDataConsent || ug.blockedFromAI) {
      return {
        ok: false,
        reason: "blocked",
        userMessage:
          "AI features require your consent. Accept the privacy notice with /privacy, then try again.",
      };
    }
  }

  // 2. Per-user cooldown (§21.3 step 3, §21.4)
  if (req.guildId && req.userId) {
    const cd = await deps.redisGet(`cd:ai:${req.guildId}:${req.userId}`);
    if (cd !== null && cd !== "") {
      return {
        ok: false,
        reason: "rate_limited",
        userMessage: "I'm on a short cooldown — try again in a few seconds.",
      };
    }
  }

  // 3. Global RPM sliding window (§21.4)
  const rpm = await deps.redisIncr("ai:rpm", 60);
  if (rpm > envInt("AI_RPM", DEFAULT_RPM)) {
    return {
      ok: false,
      reason: "rate_limited",
      userMessage: "Global AI request rate limit reached. Try again shortly.",
    };
  }

  // 4. Daily budgets: guild, global, user (§21.4)
  if (req.guildId) {
    const guildKey = `ai:guild:${req.guildId}:${today}`;
    const guildCount = await deps.redisIncr(guildKey, 86_400);
    const cfg = await deps.getCompanionConfig(req.guildId);
    const guildLimit = cfg?.dailyGuildLimit ?? DEFAULT_GUILD_DAILY_LIMIT;
    if (guildCount > guildLimit) {
      return budgetExceeded("guild", guildLimit);
    }
  }

  const globalCount = await deps.redisIncr(`ai:global:${today}`, 86_400);
  if (globalCount > envInt("AI_GLOBAL_DAILY_REQUEST_LIMIT", DEFAULT_GLOBAL_DAILY_LIMIT)) {
    return budgetExceeded("global", envInt("AI_GLOBAL_DAILY_REQUEST_LIMIT", DEFAULT_GLOBAL_DAILY_LIMIT));
  }

  if (req.guildId && req.userId) {
    const userKey = `ai:user:${req.guildId}:${req.userId}:${today}`;
    const userCount = await deps.redisIncr(userKey, 86_400);
    const cfg = await deps.getCompanionConfig(req.guildId);
    const userLimit = cfg?.perUserDailyLimit ?? DEFAULT_USER_DAILY_LIMIT;
    if (userCount > userLimit) {
      return budgetExceeded("user", userLimit);
    }
  }

  // 5. Circuit breaker — open on 429 for 60s (§21.3 step 5)
  const breakerKey = `ai:breaker:${req.guildId ?? "global"}`;
  if ((await deps.redisGet(breakerKey)) !== null) {
    return {
      ok: false,
      reason: "rate_limited",
      userMessage: "The AI provider is rate-limiting us. Try again in a minute.",
    };
  }

  // 6. Input sanitation (§21.3 step 3)
  const safeContents = sanitizeContents(req.contents);

  // 7. Call the model with timeout + one retry (§21.3 step 4)
  let output: GeminiCallOutput;
  try {
    output = await callWithRetry(deps, req, safeContents);
  } catch (err) {
    if (isRateLimitError(err)) {
      await deps.redisSet(breakerKey, "1", BREAKER_LOCKOUT_SEC);
      return {
        ok: false,
        reason: "rate_limited",
        userMessage: "The AI provider rate-limited us. Try again in a minute.",
      };
    }
    return {
      ok: false,
      reason: "error",
      userMessage: "I had trouble thinking just now. Please try again.",
    };
  }

  // 7b. Execute tool calls and feed results back (§22.6)
  if (output.functionCalls && output.functionCalls.length > 0) {
    const toolResults: Array<{ name: string; result: unknown }> = [];
    for (const fc of output.functionCalls) {
      try {
        const result = await deps.callTool({ name: fc.name, args: fc.args, guildId: req.guildId ?? "", userId: req.userId ?? "" });
        toolResults.push({ name: fc.name, result });
      } catch (err) {
        toolResults.push({
          name: fc.name,
          result: { error: err instanceof Error ? err.message : String(err) },
        });
      }
    }
    const toolResultText = toolResults
      .map((tr) => `Tool ${tr.name} returned: ${JSON.stringify(tr.result)}`)
      .join("\n");
    const followedUp = await callWithRetry(deps, {
      ...req,
      system: req.system + "\n\nYou received tool results. Use them to answer the user's request naturally.",
    }, [...safeContents, { type: "text", text: toolResultText }]);
    output = followedUp;
  }

  // 8. JSON validation with one retry (§21.3 step 6)
  let json: unknown;
  if (req.jsonSchema) {
    const parsed = validateJson(output.text, req.jsonSchema);
    if (!parsed.ok) {
      const retried = await callWithRetry(deps, {
        ...req,
        system: req.system + "\nReturn only valid JSON matching the requested schema.",
      }, safeContents);
      const parsed2 = validateJson(retried.text, req.jsonSchema);
      if (!parsed2.ok) {
        return {
          ok: false,
          reason: "error",
          userMessage: "I couldn't produce a valid structured response. Try again.",
        };
      }
      json = parsed2.value;
      output = retried;
    } else {
      json = parsed.value;
    }
  }

  // 9. Output safety filter → safe fallback (§21.3 step 7)
  let finalText = output.text;
  if (await deps.isOutputBlocked(finalText, req.guildId)) {
    finalText = SAFE_FALLBACK;
  }

  // strip mention syntax unless from a vetted tool result (§21.3 step 8)
  finalText = stripMentions(finalText);

  // record usage (§21.3 step 9)
  const usage: AIUsage = {
    inputTokens: output.usageMetadata?.inputTokens ?? 0,
    outputTokens: output.usageMetadata?.outputTokens ?? 0,
  };
  await deps.recordAIUsage({
    guildId: req.guildId,
    userId: req.userId,
    feature: req.feature,
    model: req.model,
    inputTokens: usage.inputTokens,
    outputTokens: usage.outputTokens,
  });

  // set per-user cooldown after a successful request
  if (req.guildId && req.userId) {
    await deps.redisSet(`cd:ai:${req.guildId}:${req.userId}`, "1", COOLDOWN_SEC);
  }
  // clear breaker on success
  if (req.guildId) {
    await deps.redisDel(`ai:breaker:${req.guildId}`);
  }

  return { ok: true, text: finalText, json, usage };
}

// ───────────────────────────── default Gemini wiring (real SDK) ─────────────────────────────

/** Build the real `generateContent` backed by @google/genai. Models come from env only. */
export async function createDefaultGenerateContent(): Promise<AIServiceDeps["generateContent"]> {
  // Dynamic import so the module loads in tests without the Gemini SDK present.
  const { GoogleGenAI } = await import("@google/genai");
  const ai = new GoogleGenAI({ apiKey: process.env["GEMINI_API_KEY"] ?? "" });
  return async (input: GeminiCallInput): Promise<GeminiCallOutput> => {
    const res: unknown = await ai.models.generateContent({
      model: input.model,
      contents: input.contents as unknown as ContentListUnion,
      config: {
        systemInstruction: input.systemInstruction,
        maxOutputTokens: input.maxOutputTokens,
        temperature: input.temperature,
        responseMimeType: input.responseMimeType,
        tools: input.tools as unknown as any,
      },
    });
    const r = res as {
      text?: string;
      functionCalls?: Array<{ name: string; args: unknown }>;
      usageMetadata?: { inputTokens?: number; outputTokens?: number };
    };
    return {
      text: r.text ?? "",
      functionCalls: r.functionCalls,
      usageMetadata: r.usageMetadata
        ? {
            inputTokens: Number(r.usageMetadata.inputTokens ?? 0),
            outputTokens: Number(r.usageMetadata.outputTokens ?? 0),
          }
        : undefined,
    };
  };
}
