// §18.6 Sticky messages — pure service layer (no discord.js imports).
import type { StickyMessageContent, StickyMessageRecord } from "./schemas.js";

export const STICKY_DEBOUNCE_MS = 15_000;
export const STICKY_BUSY_MESSAGE_COUNT = 5;
export const STICKY_BUSY_TIME_MS = 30_000;

/** Validate sticky message content. */
export function validateStickyContent(content: StickyMessageContent): { valid: boolean; error: string | null } {
  if (!content || (!content.content && !content.embed)) {
    return { valid: false, error: "sticky:error:empty" };
  }
  if (content.content && content.content.length > 2000) {
    return { valid: false, error: "sticky:error:tooLong" };
  }
  return { valid: true, error: null };
}

/** Determine whether a sticky should be reposted now based on debounce rules.
 * Returns { shouldRepost, reason }.
 * - shouldRepost: true if enough time/messages have passed since last repost
 * - reason: why the decision was made
 */
export function shouldRepostSticky(
  lastRepostAt: Date | null,
  messageCountSinceLastRepost: number,
  now: Date = new Date(),
): { shouldRepost: boolean; reason: "time" | "messageCount" | "none" } {
  if (lastRepostAt === null) {
    return { shouldRepost: true, reason: "time" };
  }

  const elapsedMs = now.getTime() - lastRepostAt.getTime();

  // Debounce: max once per STICKY_DEBOUNCE_MS per channel
  if (elapsedMs < STICKY_DEBOUNCE_MS) {
    return { shouldRepost: false, reason: "none" };
  }

  // In busy channels: repost after STICKY_BUSY_MESSAGE_COUNT messages OR
  // STICKY_BUSY_TIME_MS, whichever is later
  if (messageCountSinceLastRepost >= STICKY_BUSY_MESSAGE_COUNT && elapsedMs >= STICKY_BUSY_TIME_MS) {
    return { shouldRepost: true, reason: "messageCount" };
  }

  // Normal case: enough time has passed on a quiet channel
  if (messageCountSinceLastRepost === 0 && elapsedMs >= STICKY_DEBOUNCE_MS) {
    return { shouldRepost: true, reason: "time" };
  }

  return { shouldRepost: false, reason: "none" };
}

/** Create a sticky message record. */
export function createStickyRecord(
  input: { guildId: string; channelId: string; content: StickyMessageContent },
): StickyMessageRecord {
  return {
    guildId: input.guildId,
    channelId: input.channelId,
    content: input.content,
    lastMessageId: null,
  };
}

/** Update a sticky message record after reposting. */
export function updateStickyAfterRepost(
  existing: StickyMessageRecord,
  messageId: string,
): StickyMessageRecord {
  return {
    ...existing,
    lastMessageId: messageId,
  };
}
