// §16.2 Auto-roles — pure assignment logic (no discord.js imports).
// autoroles.onJoin: roles given on join (or on verification when the gate is on).
// autoroles.bots:    roles for bots that join.
// autoroles.delayMinutes: optional delay so raid accounts don't immediately get roles.

export interface AutoRoleSettings {
  /** Role ids assigned to human members on join (or after verification). */
  onJoin: string[];
  /** Role ids assigned to bots that join. */
  bots: string[];
  /** Delay in minutes before assigning onJoin roles (0 = immediate). */
  delayMinutes: number;
}

export const defaultAutoRoleSettings: AutoRoleSettings = {
  onJoin: [],
  bots: [],
  delayMinutes: 0,
};

export type AutoRoleAudience = "human" | "bot";

export interface AutoRoleDecisionInput {
  settings: AutoRoleSettings;
  audience: AutoRoleAudience;
  /** True while the verification gate is on (roles wait until the member verifies). */
  verificationGateOn: boolean;
  /** True while a raid boost is active (assignment is deferred/skipped for safety). */
  raidActive: boolean;
  /** The member's current account age in days (used by nothing here; reserved). */
  now: Date;
  /** When the member joined, used to compute whether a delay has elapsed. */
  joinedAt: Date;
}

export type AutoRoleDeferReason = "verification" | "raid" | "delay" | null;

export interface AutoRoleDecision {
  /** Whether any roles should be assigned right now. */
  assign: boolean;
  /** Role ids to assign when assign is true. */
  roleIds: string[];
  /** If not assigning yet, why (for logging / scheduling). */
  deferReason: AutoRoleDeferReason;
  /** Milliseconds to wait before assigning, when deferring for a delay. */
  delayMs: number;
}

/**
 * Decide whether and which auto-roles to assign for a joining member.
 * Pure and deterministic given the inputs — the caller performs the actual Discord
 * role assignment and any delayed scheduling.
 *
 * Rules (spec §16.2):
 * - Bots get `settings.bots`; humans get `settings.onJoin`.
 * - If the verification gate is on, human roles wait until verification (caller
 *   re-invokes after verify); bots are not gated.
 * - During a raid boost, assignment is deferred (safety) — caller retries later.
 * - A configured delay defers assignment until it elapses since join.
 */
export function decideAutoRoles(input: AutoRoleDecisionInput): AutoRoleDecision {
  const { settings, audience, verificationGateOn, raidActive, joinedAt, now } = input;

  const roleIds = audience === "bot" ? settings.bots : settings.onJoin;
  if (roleIds.length === 0) {
    return { assign: false, roleIds: [], deferReason: null, delayMs: 0 };
  }

  // Bots are not subject to the verification gate.
  if (audience === "human" && verificationGateOn) {
    return { assign: false, roleIds, deferReason: "verification", delayMs: 0 };
  }

  // Safety: don't hand out roles during an active raid.
  if (raidActive) {
    return { assign: false, roleIds, deferReason: "raid", delayMs: 0 };
  }

  const delayMs = Math.max(0, settings.delayMinutes) * 60_000;
  if (delayMs > 0) {
    const elapsed = now.getTime() - joinedAt.getTime();
    if (elapsed < delayMs) {
      return { assign: false, roleIds, deferReason: "delay", delayMs: delayMs - elapsed };
    }
  }

  return { assign: true, roleIds, deferReason: null, delayMs: 0 };
}

/** Normalise an unknown value into a clean list of unique, non-empty role ids. */
export function parseRoleIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (typeof item === "string" && item.length > 0 && !seen.has(item)) {
      seen.add(item);
      out.push(item);
    }
  }
  return out;
}

/** Normalise an unknown value into a non-negative integer number of minutes. */
export function parseDelayMinutes(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.max(0, Math.floor(value));
  }
  if (typeof value === "string") {
    const n = Number.parseInt(value, 10);
    if (Number.isFinite(n)) return Math.max(0, n);
  }
  return 0;
}