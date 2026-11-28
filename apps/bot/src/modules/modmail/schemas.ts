// §18.2 Modmail — Zod schemas and shared types (no discord.js imports).
import { z } from "zod";

export const ModmailReplyModeSchema = z.enum(["all", "prefix"]);
export type ModmailReplyMode = z.infer<typeof ModmailReplyModeSchema>;

export const ModmailSettingsSchema = z.object({
  enabled: z.boolean().default(false),
  channelId: z.string().optional(),
  replyMode: ModmailReplyModeSchema.default("prefix"),
  anonymousReplies: z.boolean().default(false),
});

export type ModmailSettings = z.infer<typeof ModmailSettingsSchema>;

export const DEFAULT_MODMAIL_SETTINGS: ModmailSettings = {
  enabled: false,
  channelId: undefined,
  replyMode: "prefix",
  anonymousReplies: false,
};

export const ModmailBlockSchema = z.object({
  guildId: z.string(),
  userId: z.string(),
  blockedAt: z.date(),
});

export type ModmailBlock = z.infer<typeof ModmailBlockSchema>;

export interface ModmailThreadData {
  id: number;
  guildId: string;
  userId: string;
  threadId: string;
  status: "open" | "closed";
  anonymousReplies: boolean;
  createdAt: Date;
  closedAt: Date | null;
}

export interface ModmailThreadRow {
  id: number;
  guildId: string;
  userId: string;
  threadId: string;
  status: string;
  anonymousReplies: boolean;
  createdAt: Date;
  closedAt: Date | null;
}

export const ModmailCloseReasonSchema = z.string().max(500).optional();

export function mapThreadRow(row: ModmailThreadRow): ModmailThreadData {
  return {
    id: row.id,
    guildId: row.guildId,
    userId: row.userId,
    threadId: row.threadId,
    status: row.status as "open" | "closed",
    anonymousReplies: row.anonymousReplies,
    createdAt: row.createdAt,
    closedAt: row.closedAt,
  };
}

export const MODMAIL_PREFIX = "!r";