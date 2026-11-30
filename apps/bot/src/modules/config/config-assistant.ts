// §24.1 Config assistant — pure service layer (no discord.js imports).
// All I/O (the AI generate call and DB writes) is injected via deps so this
// module is unit-testable without a real model, Redis, or database.
import { z } from "zod";
import {
  type SettingKey,
  type SettingValue,
  AllowedSettingValues,
  validateOverride,
} from "@modest/config-engine";
import type { AIContent } from "@modest/ai";

// ───────────────────────────── Types ─────────────────────────────

export interface ConfigChange {
  path: string;
  value: unknown;
  scope: "guild" | "channel";
  channelId?: string;
}

export interface ParseResult {
  changes: ConfigChange[];
  explanation: string;
  errors: string[];
}

export interface ValidationResult {
  valid: ConfigChange[];
  invalid: Array<{ change: ConfigChange; error: string }>;
}

export interface CurrentValue {
  current: unknown;
  channelId?: string;
  channelName?: string;
}

export interface ApplyResult {
  applied: number;
  appliedPaths: string[];
}

export interface ConfigAssistantAiDeps {
  generate: (_req: {
    feature: "assistant";
    guildId: string;
    userId: string;
    system: string;
    contents: AIContent[];
    jsonSchema?: z.ZodSchema<unknown>;
  }) => Promise<{
    ok: boolean;
    json?: unknown;
    text?: string;
    userMessage?: string;
  }>;
}

export interface ConfigAssistantPrisma {
  guildConfig: {
    findUnique: (_args: any) => Promise<{ overrides: unknown; channelOverrides: unknown } | null>;
    upsert: (_args: any) => Promise<unknown>;
  };
  configHistory: {
    create: (_args: any) => Promise<unknown>;
  };
}

// ───────────────────────────── AI response schema ─────────────────────────────

const AssistantResponseSchema = z.object({
  changes: z.array(
    z.object({
      path: z.string(),
      value: z.unknown(),
      scope: z.enum(["guild", "channel"]),
      channelId: z.string().optional(),
    }),
  ),
  explanation: z.string(),
});

// ───────────────────────────── buildSystemPrompt ─────────────────────────────

/** Build the system prompt that lists every valid setting key with its allowed
 *  values, plus the guild's channel and role names, for the AI to consume. */
export function buildSystemPrompt(
  settingKeys: SettingKey[],
  schemas: Record<string, unknown[]>,
  channelNames: Record<string, string>,
  roleNames: Record<string, string>,
): string {
  const lines: string[] = [];
  lines.push("You are a config assistant for the Track Modest Discord bot.");
  lines.push("Convert the admin's plain-language request into a list of config changes.");
  lines.push("");
  lines.push("Valid setting keys and their allowed values:");
  for (const key of settingKeys) {
    const allowed = schemas[key] ?? [];
    lines.push(`- ${key}: ${JSON.stringify(allowed)}`);
  }
  lines.push("");
  lines.push("Guild channels (id -> name):");
  for (const [id, name] of Object.entries(channelNames)) {
    lines.push(`- ${id}: #${name}`);
  }
  lines.push("");
  lines.push("Guild roles (id -> name):");
  for (const [id, name] of Object.entries(roleNames)) {
    lines.push(`- ${id}: @${name}`);
  }
  lines.push("");
  lines.push('Return strictly this JSON: { changes: [{ path, value, scope: "guild" | "channel", channelId? }], explanation }');
  lines.push("Only use setting keys and values from the list above.");
  lines.push('Use scope "channel" with a channelId for channel-specific changes; otherwise scope "guild".');
  return lines.join("\n");
}

// ───────────────────────────── parseConfigAssistantRequest ─────────────────────────────

/** Ask the AI to convert a plain-language request into config changes. The
 *  only I/O is aiDeps.generate, which is injected. */
export async function parseConfigAssistantRequest(
  aiDeps: ConfigAssistantAiDeps,
  guildId: string,
  userId: string,
  request: string,
  settingKeys: SettingKey[],
  schemas: Record<string, unknown[]>,
  channelNames: Record<string, string>,
  roleNames: Record<string, string>,
): Promise<ParseResult> {
  const system = buildSystemPrompt(settingKeys, schemas, channelNames, roleNames);

  const result = await aiDeps.generate({
    feature: "assistant",
    guildId,
    userId,
    system,
    contents: [{ type: "text", text: request }],
    jsonSchema: AssistantResponseSchema,
  });

  if (!result.ok) {
    return {
      changes: [],
      explanation: "",
      errors: [result.userMessage ?? "The assistant could not process the request."],
    };
  }

  const raw = result.json ?? result.text;
  const errors: string[] = [];
  let parsed: { changes?: unknown; explanation?: unknown } | null = null;
  try {
    parsed =
      typeof raw === "string"
        ? (JSON.parse(raw) as { changes?: unknown; explanation?: unknown })
        : (raw as { changes?: unknown; explanation?: unknown });
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
      parsed = null;
      errors.push("The assistant returned an invalid response.");
    }
  } catch {
    errors.push("The assistant returned an invalid response.");
  }

  const changes: ConfigChange[] = [];
  if (parsed && Array.isArray(parsed.changes)) {
    for (const entry of parsed.changes) {
      if (
        entry &&
        typeof entry === "object" &&
        typeof entry.path === "string" &&
        (entry.scope === "guild" || entry.scope === "channel")
      ) {
        changes.push({
          path: entry.path,
          value: entry.value,
          scope: entry.scope,
          ...(typeof entry.channelId === "string" && entry.scope === "channel"
            ? { channelId: entry.channelId }
            : {}),
        });
      }
    }
  }

  const explanation = typeof parsed?.explanation === "string" ? parsed.explanation : "";
  return { changes, explanation, errors };
}

// ───────────────────────────── validateChanges ─────────────────────────────

/** Validate every change against the setting's allowed values. Invalid
 *  changes are separated out so the assistant can report them. */
export function validateChanges(changes: ConfigChange[]): ValidationResult {
  const valid: ConfigChange[] = [];
  const invalid: Array<{ change: ConfigChange; error: string }> = [];
  for (const change of changes) {
    const validation = validateOverride(change.path, change.value);
    if (validation.success) {
      valid.push(change);
    } else {
      invalid.push({ change, error: validation.errors.join("; ") });
    }
  }
  return { valid, invalid };
}

// ───────────────────────────── buildDiffPreview ─────────────────────────────

/** Turn validated changes into human-readable diff lines, e.g.
 *  `automod.links.mode` in #media: allow → allowlist */
export function buildDiffPreview(changes: ConfigChange[], currentValues: Record<string, CurrentValue>): string[] {
  return changes.map((change) => {
    const current = currentValues[change.path];
    const oldValue = current?.current;
    let scopeText: string;
    if (change.scope === "channel") {
      const name = current?.channelName ?? change.channelId ?? "channel";
      scopeText = `in #${name}`;
    } else {
      scopeText = "guild-wide";
    }
    return `\`${change.path}\` ${scopeText}: ${formatValue(oldValue)} → ${formatValue(change.value)}`;
  });
}

function formatValue(value: unknown): string {
  if (value === undefined) return "unset";
  if (value === null) return "null";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "number" || typeof value === "string") return String(value);
  if (Array.isArray(value)) return value.length === 0 ? "[]" : `[${value.join(", ")}]`;
  return JSON.stringify(value);
}

// ───────────────────────────── applyConfigChanges ─────────────────────────────

/** Persist validated changes to GuildConfig (overrides / channelOverrides) and
 *  append a ConfigHistory row with source "assistant" per change. Returns the
 *  number of changes applied. Invalid changes must be filtered out by the
 *  caller (validateChanges) before invoking this. */
export async function applyConfigChanges(
  changes: ConfigChange[],
  guildId: string,
  actorId: string,
  prisma: ConfigAssistantPrisma,
): Promise<ApplyResult> {
  const current = await prisma.guildConfig.findUnique({
    where: { guildId },
    select: { overrides: true, channelOverrides: true },
  });

  const overrides = { ...(((current?.overrides as Record<string, unknown>) ?? {})) } as Record<string, unknown>;
  const channelOverrides = { ...(((current?.channelOverrides as Record<string, unknown>) ?? {})) } as Record<string, unknown>;

  const historyEntries: Array<{ path: string; oldValue: unknown; newValue: unknown }> = [];

  for (const change of changes) {
    if (change.scope === "channel" && change.channelId) {
      const existing = channelOverrides[change.channelId];
      const ch = (existing && typeof existing === "object" ? (existing as Record<string, unknown>) : {}) as Record<string, unknown> & {
        settings?: Record<string, unknown>;
      };
      const settings = ch.settings ?? {};
      const oldValue = settings[change.path];
      settings[change.path] = change.value;
      ch.settings = settings;
      channelOverrides[change.channelId] = ch;
      historyEntries.push({ path: change.path, oldValue, newValue: change.value });
    } else {
      const oldValue = overrides[change.path];
      overrides[change.path] = change.value;
      historyEntries.push({ path: change.path, oldValue, newValue: change.value });
    }
  }

  await prisma.guildConfig.upsert({
    where: { guildId },
    update: { overrides, channelOverrides },
    create: { guildId, overrides, channelOverrides },
  });

  for (const entry of historyEntries) {
    const data: {
      guildId: string;
      actorId: string;
      source: string;
      path: string;
      oldValue?: unknown;
      newValue?: unknown;
    } = { guildId, actorId, source: "assistant", path: entry.path, newValue: entry.newValue };
    if (entry.oldValue !== undefined) {
      data.oldValue = entry.oldValue;
    }
    await prisma.configHistory.create({ data });
  }

  return { applied: historyEntries.length, appliedPaths: historyEntries.map((e) => e.path) };
}

// Re-exported for convenience / documentation of the value constraint source.
export { AllowedSettingValues, type SettingValue };
