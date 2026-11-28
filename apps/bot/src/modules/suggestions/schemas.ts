// §17.5 Suggestions — Zod schemas and shared types (no discord.js imports).
import { z } from "zod";

export const SuggestionStatusSchema = z.enum([
  "pending",
  "accepted",
  "denied",
  "implemented",
]);

export type SuggestionStatus = z.infer<typeof SuggestionStatusSchema>;

export const SuggestionCreateInputSchema = z.object({
  content: z.string().min(1).max(2000),
});

export type SuggestionCreateInput = z.infer<typeof SuggestionCreateInputSchema>;

export const SuggestionSettingsSchema = z.object({
  enabled: z.boolean().default(false),
  channelId: z.string().optional(),
});

export type SuggestionSettings = z.infer<typeof SuggestionSettingsSchema>;

export const DEFAULT_SUGGESTION_SETTINGS: SuggestionSettings = {
  enabled: false,
  channelId: undefined,
};

// The persisted Suggestion row (mirrors the Prisma `Suggestion` model).
export interface SuggestionRow {
  id: number;
  guildId: string;
  number: number;
  authorId: string;
  content: string;
  messageId: string | null;
  up: string[];
  down: string[];
  status: SuggestionStatus;
  staffNote: string | null;
  createdAt: Date;
}

// Domain type used by the service layer.
export interface SuggestionData {
  id: number;
  guildId: string;
  number: number;
  authorId: string;
  content: string;
  messageId: string | null;
  up: string[];
  down: string[];
  status: SuggestionStatus;
  staffNote: string | null;
  createdAt: Date;
}

// Embed data for building the suggestion message.
export interface SuggestionEmbedData {
  guildId: string;
  number: number;
  authorId: string;
  content: string;
  upCount: number;
  downCount: number;
  status: SuggestionStatus;
  staffNote: string | null;
  createdAt: Date;
}

export function mapRowToData(row: SuggestionRow): SuggestionData {
  return {
    id: row.id,
    guildId: row.guildId,
    number: row.number,
    authorId: row.authorId,
    content: row.content,
    messageId: row.messageId,
    up: row.up,
    down: row.down,
    status: row.status,
    staffNote: row.staffNote,
    createdAt: row.createdAt,
  };
}

export function dataToEmbedData(data: SuggestionData): SuggestionEmbedData {
  return {
    guildId: data.guildId,
    number: data.number,
    authorId: data.authorId,
    content: data.content,
    upCount: data.up.length,
    downCount: data.down.length,
    status: data.status,
    staffNote: data.staffNote,
    createdAt: data.createdAt,
  };
}

export function parseStatus(status: string): SuggestionStatus {
  const parsed = SuggestionStatusSchema.safeParse(status);
  return parsed.success ? parsed.data : "pending";
}

export function calculateRepReward(status: SuggestionStatus): number {
  return status === "implemented" ? 5 : 0;
}