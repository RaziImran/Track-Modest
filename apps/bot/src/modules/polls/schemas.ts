// §17.3 Polls — Zod schemas and shared types (no discord.js imports).
import { z } from "zod";

export const PollOptionSchema = z.object({
  label: z.string().min(1).max(100),
  emoji: z.string().optional(),
});

export type PollOption = z.infer<typeof PollOptionSchema>;

export const PollCreateInputSchema = z.object({
  question: z.string().min(1).max(300),
  options: z.array(PollOptionSchema).min(2).max(20),
  /** Duration in seconds (min 60, max 30 days). Omit for default (24h). */
  durationSec: z.number().int().min(60).max(30 * 24 * 60 * 60).optional(),
  anonymous: z.boolean().default(false),
  multi: z.boolean().default(false),
});

export type PollCreateInput = z.infer<typeof PollCreateInputSchema>;

export const PollSettingsSchema = z.object({
  enabled: z.boolean().default(false),
});

export type PollSettings = z.infer<typeof PollSettingsSchema>;

export const DEFAULT_POLL_SETTINGS: PollSettings = {
  enabled: false,
};

// The persisted / domain poll row. All IDs are strings (snowflakes) except the
// internal surrogate `id`, which is kept as a string at the domain boundary.
export interface PollData {
  id: string;
  guildId: string;
  channelId: string;
  messageId: string;
  question: string;
  options: PollOption[];
  votes: Record<string, number[]>;
  anonymous: boolean;
  multi: boolean;
  endsAt: Date | null;
  ended: boolean;
  createdBy: string;
  createdAt: Date;
}

export interface PollRow {
  id: number;
  guildId: string;
  channelId: string;
  messageId: string | null;
  question: string;
  options: unknown;
  votes: unknown;
  anonymous: boolean;
  multi: boolean;
  endsAt: Date | null;
  ended: boolean;
  createdBy: string;
  createdAt: Date;
}
