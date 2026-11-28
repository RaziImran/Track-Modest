// §18.3 Custom commands & auto-responders — pure service layer (no discord.js imports).
// Handles name validation, variable rendering (welcome vars + {args}/{channel}/{random}),
// auto-responder matching by matchMode (regex via re2), cooldown math, and autocomplete.
import { compileRegex } from "./safeRegex.js";
import type {
  CustomCommandVars,
  CustomResponse,
  MatchMode,
} from "./schemas.js";

export type {
  CustomCommandDef,
  CustomCommandKind,
  CustomCommandVars,
  CustomCommandsSettings,
  CustomResponse,
  MatchMode,
} from "./schemas.js";

// §18.3: cooldown default is 30 s per responder per channel.
export const DEFAULT_COOLDOWN_SEC = 30;

// ───────────────────────────── Name validation ─────────────────────────────

const NAME_RE = /^[a-z0-9_-]{1,32}$/;

export interface NameValidation {
  valid: boolean;
  error: "empty" | "tooLong" | "invalidChars" | null;
}

/** Validate a custom-command name (used as the `/c name` autocomplete value). */
export function validateCommandName(raw: string): NameValidation {
  const name = raw.trim().toLowerCase();
  if (name.length === 0) return { valid: false, error: "empty" };
  if (name.length > 32) return { valid: false, error: "tooLong" };
  if (!NAME_RE.test(name)) return { valid: false, error: "invalidChars" };
  return { valid: true, error: null };
}

/** Normalise a command name for storage/lookup. */
export function normalizeCommandName(raw: string): string {
  return raw.trim().toLowerCase();
}

// ───────────────────────────── Variable rendering ─────────────────────────────

/** Built-in variable names (excluding the dynamic {random:...} form). */
export const TEMPLATE_VARIABLES = [
  "user",
  "username",
  "server",
  "memberCount",
  "memberCountOrdinal",
  "accountAge",
  "rulesChannel",
  "inviter",
  "args",
  "channel",
] as const;

export interface RenderOptions {
  /** Random source for {random:a|b|c}; defaults to Math.random. Injectable for tests. */
  random?: () => number;
}

/**
 * Apply template variables to a response string.
 * Supports the welcome-template variables plus {args}, {channel}, and {random:a|b|c}.
 */
export function applyTemplateVars(
  template: string,
  vars: CustomCommandVars,
  options: RenderOptions = {},
): string {
  const random = options.random ?? Math.random;
  let result = template;

  // {random:a|b|c} — pick one of the pipe-separated options.
  result = result.replace(/\{random:([^{}]*)\}/g, (_match, body: string) => {
    const choices = body.split("|");
    if (choices.length === 0) return "";
    const idx = Math.min(choices.length - 1, Math.floor(random() * choices.length));
    return choices[idx] ?? "";
  });

  // Static variables.
  for (const [key, value] of Object.entries(vars)) {
    if (value === undefined || value === null) continue;
    result = result.split(`{${key}}`).join(String(value));
  }
  return result;
}

/** Render a stored response payload's content with variables applied. */
export function renderResponseContent(
  response: CustomResponse,
  vars: CustomCommandVars,
  options: RenderOptions = {},
): string {
  if (!response.content) return "";
  return applyTemplateVars(response.content, vars, options);
}

// ───────────────────────────── Auto-responder matching ─────────────────────────────

export interface ResponderLike {
  id: number;
  trigger: string;
  matchMode: MatchMode;
  allowedRoles: string[];
  cooldownSec?: number;
  response?: CustomResponse;
}

export interface MatchInput {
  content: string;
  memberRoleIds: string[];
}

/** Coerce a stored matchMode string into a known MatchMode (defaults to exact). */
export function coerceMatchMode(raw: string): MatchMode {
  switch (raw) {
    case "exact":
    case "contains":
    case "startsWith":
    case "regex":
      return raw;
    default:
      return "exact";
  }
}

/** Test a single responder against a message. Pure; regex uses re2 when available. */
export function responderMatches(responder: ResponderLike, input: MatchInput): boolean {
  // Role restriction: if set, the author must hold at least one allowed role.
  if (responder.allowedRoles.length > 0) {
    const hasRole = responder.allowedRoles.some((r) => input.memberRoleIds.includes(r));
    if (!hasRole) return false;
  }

  const text = input.content;
  switch (coerceMatchMode(responder.matchMode)) {
    case "exact":
      return text === responder.trigger;
    case "contains":
      return text.includes(responder.trigger);
    case "startsWith":
      return text.startsWith(responder.trigger);
    case "regex": {
      const compiled = compileRegex(responder.trigger);
      return compiled ? compiled.test(text) : false;
    }
    default:
      return false;
  }
}

export interface ResponderSelection {
  matched: boolean;
  responder: ResponderLike | null;
}

/** Find the first responder (in priority order) that matches the message. */
export function selectResponder(
  responders: ResponderLike[],
  input: MatchInput,
): ResponderSelection {
  for (const responder of responders) {
    if (responderMatches(responder, input)) {
      return { matched: true, responder };
    }
  }
  return { matched: false, responder: null };
}

// ───────────────────────────── Cooldown ─────────────────────────────

/** Remaining cooldown in ms for a responder last used at `lastUsedAt`. */
export function cooldownRemainingMs(
  lastUsedAt: Date | number | null | undefined,
  now: Date | number,
  cooldownSec: number,
): number {
  if (lastUsedAt === null || lastUsedAt === undefined) return 0;
  const last = typeof lastUsedAt === "number" ? lastUsedAt : lastUsedAt.getTime();
  const nowMs = typeof now === "number" ? now : now.getTime();
  const elapsed = nowMs - last;
  const remaining = cooldownSec * 1000 - elapsed;
  return remaining > 0 ? remaining : 0;
}

/** True when the responder is still cooling down for this channel. */
export function isOnCooldown(
  lastUsedAt: Date | number | null | undefined,
  now: Date | number,
  cooldownSec: number,
): boolean {
  return cooldownRemainingMs(lastUsedAt, now, cooldownSec) > 0;
}

// ───────────────────────────── Autocomplete ─────────────────────────────

/** Filter command names by a query prefix (case-insensitive), capped at 25. */
export function filterAutocomplete(names: string[], query: string, limit = 25): string[] {
  const q = query.trim().toLowerCase();
  const matches = q.length === 0 ? names : names.filter((n) => n.toLowerCase().includes(q));
  return matches.slice(0, limit);
}

// ───────────────────────────── Misc helpers ─────────────────────────────

/** Coerce a stored cooldown value, falling back to the 30 s default. */
export function coerceCooldown(raw: unknown): number {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return Math.max(0, Math.min(3600, Math.trunc(raw)));
  }
  return DEFAULT_COOLDOWN_SEC;
}