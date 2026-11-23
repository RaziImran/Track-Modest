// §18.1 Tickets — Zod schemas and shared types (no discord.js imports).
import { z } from "zod";

// A single configurable ticket category (e.g. "Support", "Report a user").
export const TicketCategorySchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  description: z.string().optional(),
  emoji: z.string().optional(),
  staffRoleIds: z.array(z.string()).default([]),
  /** Optional modal shown to the opener before the ticket is created. */
  questionModal: z
    .object({
      title: z.string().min(1),
      questions: z.array(z.string().min(1)).default([]),
    })
    .optional(),
});

export type TicketCategory = z.infer<typeof TicketCategorySchema>;

export const TicketModeSchema = z.enum(["channel", "thread"]);
export type TicketMode = z.infer<typeof TicketModeSchema>;

export const TicketSettingsSchema = z.object({
  enabled: z.boolean().default(false),
  mode: TicketModeSchema.default("channel"),
  maxOpenPerUser: z.number().int().min(1).default(1),
  autoCloseHours: z.number().int().min(1).default(48),
  transcriptChannelId: z.string().optional(),
  /** Parent channel (thread mode) or category (channel mode) for new tickets. */
  channelId: z.string().optional(),
  categories: z.array(TicketCategorySchema).default([]),
});

export type TicketSettings = z.infer<typeof TicketSettingsSchema>;

export const DEFAULT_TICKET_SETTINGS: TicketSettings = {
  enabled: false,
  mode: "channel",
  maxOpenPerUser: 1,
  autoCloseHours: 48,
  transcriptChannelId: undefined,
  channelId: undefined,
  categories: [],
};

// A single message captured for a transcript.
export const TranscriptMessageSchema = z.object({
  authorId: z.string(),
  authorName: z.string(),
  content: z.string(),
  /** ISO-8601 timestamp string. */
  timestamp: z.string(),
  attachments: z.array(z.string()).default([]),
});

export type TranscriptMessage = z.infer<typeof TranscriptMessageSchema>;

// The persisted Ticket row (mirrors the Prisma `Ticket` model — ids are strings).
export interface TicketRecord {
  id: number;
  guildId: string;
  number: number;
  channelId: string;
  openerId: string;
  category: string;
  claimedBy: string | null;
  status: string; // "open" | "claimed" | "closed"
  rating: number | null;
  transcriptUrl: string | null;
  createdAt: Date;
  closedAt: Date | null;
}