// §19.4 Analytics — Zod schemas and shared types.
import { z } from "zod";

export const DailyGuildStatSchema = z.object({
  guildId: z.string(),
  date: z.string(), // "YYYY-MM-DD" UTC
  messages: z.number().int().nonnegative().default(0),
  joins: z.number().int().nonnegative().default(0),
  leaves: z.number().int().nonnegative().default(0),
  activeUsers: z.number().int().nonnegative().default(0),
  voiceMinutes: z.number().int().nonnegative().default(0),
  automodHits: z.number().int().nonnegative().default(0),
  modActions: z.number().int().nonnegative().default(0),
  hourly: z.array(z.number().int().nonnegative()).default([]),
});
export type DailyGuildStat = z.infer<typeof DailyGuildStatSchema>;

export const AnalyticsOptOutSchema = z.object({
  guildId: z.string(),
  enabled: z.boolean().default(true),
});
export type AnalyticsOptOut = z.infer<typeof AnalyticsOptOutSchema>;

export const WeeklyReportInputSchema = z.object({
  guildId: z.string(),
  newMembers: z.number().int().nonnegative(),
  leftMembers: z.number().int().nonnegative(),
  messages: z.number().int().nonnegative(),
  busiestHour: z.number().int().min(0).max(23).nullable(),
  automodHitsByRule: z.record(z.number().int().nonnegative()),
  raidsBlocked: z.number().int().nonnegative(),
  casesByType: z.record(z.number().int().nonnegative()),
  openReports: z.number().int().nonnegative(),
  topHelpers: z.array(z.object({ userId: z.string(), repEarned: z.number() })),
  strictnessRecommendation: z.string().nullable(),
  sizeSuggestion: z.string().nullable(),
});
export type WeeklyReportInput = z.infer<typeof WeeklyReportInputSchema>;

export const AnalyticsServiceDeps = z.object({}).passthrough();
export type AnalyticsServiceDepsType = Record<string, unknown>;
