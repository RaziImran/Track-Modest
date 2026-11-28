// §19.2 Outgoing webhooks — Zod schemas for webhook configuration.
import { z } from "zod";

export const WebhookEventSchema = z.enum([
  "mod_action",
  "mod_notice",
  "mod_undo",
  "automod_hit",
  "report_escalated",
]);

export type WebhookEvent = z.infer<typeof WebhookEventSchema>;

export const AddWebhookSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  url: z.string().url("Invalid webhook URL"),
  events: z.array(WebhookEventSchema).min(1).max(10),
  channelId: z.string().optional(),
});

export type AddWebhookInput = z.infer<typeof AddWebhookSchema>;

export const TestWebhookSchema = z.object({
  webhookId: z.string().min(1),
});

export type TestWebhookInput = z.infer<typeof TestWebhookSchema>;

export interface WebhookRecord {
  id: string;
  guildId: string;
  name: string | null;
  url: string;
  secret: string;
  events: string;
  channelId: string | null;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface WebhookDeliveryResult {
  success: boolean;
  statusCode?: number;
  error?: string;
}
