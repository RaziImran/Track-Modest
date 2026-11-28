// §19.2 Outgoing webhooks — pure service layer (no discord.js imports).
/* global URL */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { WebhookDeliveryResult, WebhookRecord } from "./schemas.js";

/** Generate a per-guild HMAC secret for signing webhook payloads. */
export function generateWebhookSecret(): string {
  return randomBytes(32).toString("hex");
}

/** Sign a payload with HMAC-SHA256 using the guild secret. */
export function signPayload(secret: string, payload: string): string {
  return createHmac("sha256", secret).update(payload).digest("hex");
}

/** Build the signature header value for an outgoing webhook request. */
export function buildSignatureHeader(secret: string, payload: string): string {
  return `sha256=${signPayload(secret, payload)}`;
}

/** Verify a webhook signature (constant-time comparison). */
export function verifySignature(secret: string, payload: string, signature: string): boolean {
  const expected = signPayload(secret, payload);
  if (!signature.startsWith("sha256=")) return false;
  const sigHex = signature.slice(7);
  try {
    return timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(sigHex, "hex"));
  } catch {
    return false;
  }
}

/** Compute exponential backoff delay (ms) for retry attempt N (1-based). */
export function backoffDelayMs(attempt: number): number {
  // 1s, 4s, 16s for attempts 1, 2, 3
  return Math.pow(4, attempt - 1) * 1000;
}

/** Determine whether a webhook should receive a given event type. */
export function webhookHandlesEvent(webhook: Pick<WebhookRecord, "events" | "active">, event: string): boolean {
  if (!webhook.active) return false;
  return webhook.events.split(",").includes(event);
}

/** Validate a webhook URL is reachable-format (basic check). */
export function isValidWebhookUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

/** Build a delivery result for a successful webhook POST. */
export function successResult(statusCode: number): WebhookDeliveryResult {
  return { success: true, statusCode };
}

/** Build a delivery result for a failed webhook POST. */
export function failureResult(error: string, statusCode?: number): WebhookDeliveryResult {
  return { success: false, error, statusCode };
}
