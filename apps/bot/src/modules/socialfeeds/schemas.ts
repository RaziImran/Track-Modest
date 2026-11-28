// §19.1 Social feeds — Zod validation schemas and shared types.
// A feed row maps to packages/db Prisma `Feed` (schema.prisma line 454).
import { z } from "zod";

/** Supported feed source types (§19.1). */
export const FEED_TYPES = ["youtube", "twitch", "rss", "reddit"] as const;
export type FeedType = (typeof FEED_TYPES)[number];

/** Free-tier per-guild feed limit (§19.1: 5 feeds free, more for premium). */
export const FREE_FEED_LIMIT = 5;

/** Default poll interval in minutes for each feed type (§19.1). */
export const FEED_POLL_MINUTES: Record<FeedType, number> = {
  youtube: 10,
  twitch: 3,
  rss: 15,
  reddit: 15,
};

export const FeedTypeSchema = z.enum(FEED_TYPES);

/** Template variables available to feed message templates (§19.1). */
export interface FeedTemplateVars {
  title: string;
  url: string;
  author: string;
}

/** A normalised feed record used by the service and UI layers. */
export interface FeedRecord {
  id: number;
  guildId: string;
  type: FeedType;
  source: string;
  channelId: string;
  message: string | null;
  pingRoleId: string | null;
  lastItemId: string | null;
  createdAt: Date;
}

/** Input for adding a feed via /feed add. */
export interface AddFeedInput {
  guildId: string;
  type: FeedType;
  source: string;
  channelId: string;
  message?: string | null;
  pingRoleId?: string | null;
}

export const AddFeedInputSchema = z.object({
  guildId: z.string().min(1),
  type: FeedTypeSchema,
  source: z.string().min(1).max(500),
  channelId: z.string().min(1),
  message: z.string().min(1).max(1024).optional().nullable(),
  pingRoleId: z.string().min(1).optional().nullable(),
});
export type AddFeedInputParsed = z.infer<typeof AddFeedInputSchema>;

/** Result of validating a feed source string. */
export interface SourceValidation {
  valid: boolean;
  /** Normalised source (e.g. resolved RSS url or channel id) when valid. */
  normalized?: string;
  error?: string;
}

/** A single parsed feed item from any source type. */
export interface FeedItem {
  id: string;
  title: string;
  url: string;
  author: string;
}

/** Decision for whether a freshly polled item should be posted. */
export interface FeedDecision {
  post: boolean;
  /** The lastItemId to persist after this poll. */
  nextLastItemId: string;
}