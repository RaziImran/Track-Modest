// §18.5 Scheduled & recurring messages — Zod validation schemas and shared types.
import { z } from "zod";

export const ScheduledMessageContentSchema = z.object({
  content: z.string().min(1).max(2000).optional().nullable(),
  embed: z
    .object({
      title: z.string().min(1).max(256).optional().nullable(),
      description: z.string().min(1).max(4096).optional().nullable(),
      color: z.number().int().min(0).max(0xffffff).optional().nullable(),
      fields: z
        .array(
          z.object({
            name: z.string().min(1).max(256),
            value: z.string().min(1).max(1024),
            inline: z.boolean().optional(),
          })
        )
        .max(25)
        .optional()
        .nullable(),
      footer: z
        .object({
          text: z.string().min(1).max(2048),
          icon_url: z.string().url().optional().nullable(),
        })
        .optional()
        .nullable(),
      timestamp: z.boolean().optional(),
      thumbnail: z
        .object({ url: z.string().url() })
        .optional()
        .nullable(),
      image: z
        .object({ url: z.string().url() })
        .optional()
        .nullable(),
      author: z
        .object({
          name: z.string().min(1).max(256),
          url: z.string().url().optional().nullable(),
          icon_url: z.string().url().optional().nullable(),
        })
        .optional()
        .nullable(),
    })
    .optional()
    .nullable(),
});

export type ScheduledMessageContent = z.infer<typeof ScheduledMessageContentSchema>;

export const ScheduledMessageSchema = z.object({
  id: z.number().int().positive(),
  guildId: z.string().min(1),
  channelId: z.string().min(1),
  content: ScheduledMessageContentSchema,
  cron: z.string().min(1).optional().nullable(),
  runAt: z.date().optional().nullable(),
  timezone: z.string().min(1).default("UTC"),
  enabled: z.boolean().default(true),
  createdBy: z.string().min(1),
  createdAt: z.date(),
});

export type ScheduledMessageRecord = z.infer<typeof ScheduledMessageSchema>;

// Input for creating a scheduled message
export const CreateScheduledMessageInputSchema = z.object({
  guildId: z.string().min(1),
  channelId: z.string().min(1),
  content: ScheduledMessageContentSchema,
  cron: z.string().min(1).optional().nullable(),
  runAt: z.date().optional().nullable(),
  timezone: z.string().min(1).default("UTC"),
  createdBy: z.string().min(1),
});

export type CreateScheduledMessageInput = z.infer<typeof CreateScheduledMessageInputSchema>;

// Parsed schedule result
export interface ParsedSchedule {
  cron?: string; // cron expression for recurring
  runAt?: Date; // one-off execution time
  timezone: string;
  isRecurring: boolean;
  error?: string;
}

// Natural language parse input
export interface ScheduleParseInput {
  when: string;
  timezone: string;
}