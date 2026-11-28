// §18.6 Sticky messages — Zod schemas and shared types (no discord.js imports).
import { z } from "zod";

export const StickyMessageContentSchema = z.object({
  content: z.string().min(1).max(2000).optional().nullable(),
  embed: z.unknown().optional().nullable(),
});
export type StickyMessageContent = z.infer<typeof StickyMessageContentSchema>;

export interface StickyMessageRecord {
  guildId: string;
  channelId: string;
  content: StickyMessageContent;
  lastMessageId: string | null;
}

export const StickySettingsSchema = z.object({
  enabled: z.boolean().default(true),
});
export type StickySettings = z.infer<typeof StickySettingsSchema>;

export const defaultStickySettings: StickySettings = {
  enabled: true,
};

// Debounce constants (§18.6)
export const STICKY_DEBOUNCE_MS = 15_000; // max once per 15s per channel
export const STICKY_BUSY_MESSAGE_COUNT = 5; // repost after 5 messages
export const STICKY_BUSY_TIME_MS = 30_000; // or 30s, whichever later
