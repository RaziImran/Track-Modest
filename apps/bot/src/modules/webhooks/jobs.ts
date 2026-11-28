// §19.2 Outgoing webhooks — retry job for failed deliveries.
import type { WebhookRecord } from "./schemas.js";
import { backoffDelayMs } from "./service.js";

export interface WebhookRetryJobData {
  webhookId: string;
  guildId: string;
  event: string;
  payload: string;
  attempt: number;
}

/** Compute the next retry delay for a failed webhook delivery. */
export function computeRetryDelay(attempt: number): number {
  return backoffDelayMs(attempt);
}

/** Determine if a webhook delivery should be retried (max 3 attempts). */
export function shouldRetry(attempt: number): boolean {
  return attempt <= 3;
}

/** Build retry job data from a webhook record and failed delivery. */
export function buildRetryJob(
  webhook: WebhookRecord,
  event: string,
  payload: string,
  attempt: number,
): WebhookRetryJobData {
  return {
    webhookId: webhook.id,
    guildId: webhook.guildId,
    event,
    payload,
    attempt,
  };
}
