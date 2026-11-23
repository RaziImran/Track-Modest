// §20.2 Helper rep — pure help-channel logic (no discord.js imports).
// A help channel is "marked" so the ✅ Solved flow can award the helper +10 rep.
// customId format handled by the discord wiring in index.ts:
//   rep:help:solved:<guildId>:<threadId>
import type { RepAwardInput, RepAwardResult } from "./schemas.js";

/** Base rep awarded to a helper when an asker marks a thread solved (§20.2 helper source). */
export const HELPER_SOLVED_BASE = 10;

/** Minimal award dependency so the helper flow is unit-testable without discord.js. */
export interface HelperAwardDeps {
  award: (input: RepAwardInput) => Promise<RepAwardResult>;
  /** Whether the given user id is a bot. May be sync or async. */
  isBot: (userId: string) => boolean | Promise<boolean>;
}

export interface HelperAwardInput {
  guildId: string;
  askerId: string;
  helperId: string;
}

export type HelperAwardSkipReason = "guild" | "self" | "bot";

export type HelperAwardOutcome =
  | { ok: true; result: RepAwardResult }
  | { ok: false; reason: HelperAwardSkipReason };

/**
 * Validate and award helper rep for a ✅ Solved action.
 * The asker cannot mark themselves, and a bot cannot be the helper.
 * All rep gain goes through the single award() entry point (caps/multipliers apply there).
 */
export async function awardHelperRep(
  deps: HelperAwardDeps,
  input: HelperAwardInput,
): Promise<HelperAwardOutcome> {
  if (!input.guildId) {
    return { ok: false, reason: "guild" };
  }
  if (input.askerId === input.helperId) {
    return { ok: false, reason: "self" };
  }
  const helperIsBot = await deps.isBot(input.helperId);
  if (helperIsBot) {
    return { ok: false, reason: "bot" };
  }

  const result = await deps.award({
    guildId: input.guildId,
    userId: input.helperId,
    source: "helper",
    baseAmount: HELPER_SOLVED_BASE,
  });
  return { ok: true, result };
}

// --- Thread-bound Solved flow (pure helpers, unit-tested) ---

/** customId used by the ✅ Solved button. Bound to a specific thread id. */
export const SOLVED_CUSTOM_ID_PREFIX = "rep:help:solved:";

/** Build the ✅ Solved customId for a specific help thread. */
export function buildSolvedCustomId(guildId: string, threadId: string): string {
  return `${SOLVED_CUSTOM_ID_PREFIX}${guildId}:${threadId}`;
}

export interface SolvedContext {
  guildId: string;
  threadId: string;
}

/**
 * Parse and validate a ✅ Solved customId.
 * Returns null for any malformed or non-solved customId.
 * customId format: rep:help:solved:<guildId>:<threadId>
 */
export function parseSolvedCustomId(customId: string): SolvedContext | null {
  if (!customId.startsWith(SOLVED_CUSTOM_ID_PREFIX)) return null;
  const parts = customId.split(":");
  // ["rep", "help", "solved", "<guildId>", "<threadId>"]
  if (parts.length !== 5) return null;
  const guildId = parts[3];
  const threadId = parts[4];
  if (!guildId || !threadId) return null;
  return { guildId, threadId };
}

/**
 * Validate that a ✅ Solved button press happened in the bound thread, and that the
 * thread's parent channel is a configured help channel.
 * Returns the parent (help channel) id on success, or null if the binding is invalid.
 */
export function validateSolvedBinding(input: {
  boundGuildId: string;
  boundThreadId: string;
  interactionGuildId: string | null | undefined;
  currentChannelId: string | null | undefined;
  threadParentId: string | null | undefined;
  helpChannelIds: readonly string[] | null | undefined;
}): string | null {
  const {
    boundGuildId,
    boundThreadId,
    interactionGuildId,
    currentChannelId,
    threadParentId,
    helpChannelIds,
  } = input;

  // Guild must match the one encoded in the button.
  if (!interactionGuildId || interactionGuildId !== boundGuildId) return null;
  // The press must happen inside the bound thread (not a stale panel in another channel).
  if (!currentChannelId || currentChannelId !== boundThreadId) return null;
  // The thread must still live under a configured help channel.
  if (!threadParentId || !helpChannelIds || !helpChannelIds.includes(threadParentId)) {
    return null;
  }
  return threadParentId;
}

/** Minimal message shape needed to resolve a helper from thread messages. */
export interface ThreadMessageLike {
  authorId: string;
  bot: boolean;
  createdTimestamp: number;
}

/**
 * Resolve the helper: the most recent non-bot author in the thread other than the asker.
 * Returns null when the asker has not been helped by anyone yet (self-only or bot-only).
 */
export function resolveThreadHelper(
  messages: readonly ThreadMessageLike[],
  askerId: string,
): string | null {
  let best: { authorId: string; createdTimestamp: number } | null = null;
  for (const m of messages) {
    if (m.authorId === askerId) continue;
    if (m.bot) continue;
    if (!best || m.createdTimestamp > best.createdTimestamp) {
      best = { authorId: m.authorId, createdTimestamp: m.createdTimestamp };
    }
  }
  return best?.authorId ?? null;
}

/** In-memory registry of channels marked as help channels, keyed by guild then channel id. */
export class HelpChannelRegistry {
  private readonly byGuild = new Map<string, Set<string>>();

  register(guildId: string, channelId: string): void {
    let channels = this.byGuild.get(guildId);
    if (!channels) {
      channels = new Set<string>();
      this.byGuild.set(guildId, channels);
    }
    channels.add(channelId);
  }

  unregister(guildId: string, channelId: string): void {
    this.byGuild.get(guildId)?.delete(channelId);
  }

  has(guildId: string, channelId: string): boolean {
    return this.byGuild.get(guildId)?.has(channelId) ?? false;
  }

  list(guildId: string): string[] {
    return [...(this.byGuild.get(guildId) ?? [])];
  }

  clear(guildId?: string): void {
    if (guildId) {
      this.byGuild.delete(guildId);
    } else {
      this.byGuild.clear();
    }
  }
}

/** Shared registry instance used by the discord wiring in index.ts. */
export const helpChannelRegistry = new HelpChannelRegistry();