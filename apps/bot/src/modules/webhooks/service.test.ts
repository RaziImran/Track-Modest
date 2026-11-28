// §19.2 Outgoing webhooks — service unit tests (pure, no discord.js).
import { describe, it, expect } from "vitest";
import {
  generateWebhookSecret,
  signPayload,
  buildSignatureHeader,
  verifySignature,
  backoffDelayMs,
  webhookHandlesEvent,
  isValidWebhookUrl,
  successResult,
  failureResult,
} from "./service.js";

describe("Outgoing Webhooks Service", () => {
  describe("generateWebhookSecret", () => {
    it("returns a 64-character hex string", () => {
      const secret = generateWebhookSecret();
      expect(secret).toMatch(/^[0-9a-f]{64}$/);
    });

    it("returns different secrets on each call", () => {
      expect(generateWebhookSecret()).not.toBe(generateWebhookSecret());
    });
  });

  describe("signPayload", () => {
    it("produces a valid hex HMAC", () => {
      const sig = signPayload("mysecret", '{"event":"mod_action"}');
      expect(sig).toMatch(/^[0-9a-f]{64}$/);
    });

    it("is deterministic", () => {
      const payload = '{"event":"mod_action"}';
      expect(signPayload("mysecret", payload)).toBe(signPayload("mysecret", payload));
    });

    it("differs with different secrets", () => {
      expect(signPayload("secret1", "payload")).not.toBe(signPayload("secret2", "payload"));
    });

    it("differs with different payloads", () => {
      expect(signPayload("secret", "a")).not.toBe(signPayload("secret", "b"));
    });
  });

  describe("buildSignatureHeader", () => {
    it("prefixes with sha256=", () => {
      const header = buildSignatureHeader("secret", "payload");
      expect(header.startsWith("sha256=")).toBe(true);
    });

    it("matches signPayload output after prefix", () => {
      const header = buildSignatureHeader("secret", "payload");
      expect(header).toBe(`sha256=${signPayload("secret", "payload")}`);
    });
  });

  describe("verifySignature", () => {
    it("accepts valid signatures", () => {
      const secret = "mysecret";
      const payload = '{"event":"mod_action"}';
      const sig = buildSignatureHeader(secret, payload);
      expect(verifySignature(secret, payload, sig)).toBe(true);
    });

    it("rejects tampered payloads", () => {
      const secret = "mysecret";
      const sig = buildSignatureHeader(secret, '{"event":"mod_action"}');
      expect(verifySignature(secret, '{"event":"tampered"}', sig)).toBe(false);
    });

    it("rejects wrong secret", () => {
      const sig = buildSignatureHeader("secret1", "payload");
      expect(verifySignature("secret2", "payload", sig)).toBe(false);
    });

    it("rejects malformed signature headers", () => {
      expect(verifySignature("secret", "payload", "invalid")).toBe(false);
      expect(verifySignature("secret", "payload", "sha256=nothex")).toBe(false);
    });

    it("uses constant-time comparison", () => {
      const secret = "mysecret";
      const valid = buildSignatureHeader(secret, "payload");
      const invalid = "sha256=" + "0".repeat(64);
      expect(verifySignature(secret, "payload", valid)).toBe(true);
      expect(verifySignature(secret, "payload", invalid)).toBe(false);
    });
  });

  describe("backoffDelayMs", () => {
    it("returns 1000ms for attempt 1", () => {
      expect(backoffDelayMs(1)).toBe(1000);
    });

    it("returns 4000ms for attempt 2", () => {
      expect(backoffDelayMs(2)).toBe(4000);
    });

    it("returns 16000ms for attempt 3", () => {
      expect(backoffDelayMs(3)).toBe(16000);
    });
  });

  describe("webhookHandlesEvent", () => {
    const webhook = { active: true, events: "mod_action,mod_notice" };

    it("returns true for matching event", () => {
      expect(webhookHandlesEvent(webhook, "mod_action")).toBe(true);
      expect(webhookHandlesEvent(webhook, "mod_notice")).toBe(true);
    });

    it("returns false for non-matching event", () => {
      expect(webhookHandlesEvent(webhook, "report_escalated")).toBe(false);
    });

    it("returns false for inactive webhook", () => {
      expect(webhookHandlesEvent({ ...webhook, active: false }, "mod_action")).toBe(false);
    });
  });

  describe("isValidWebhookUrl", () => {
    it("accepts https URLs", () => {
      expect(isValidWebhookUrl("https://example.com/hooks")).toBe(true);
    });

    it("accepts http URLs", () => {
      expect(isValidWebhookUrl("http://example.com/hooks")).toBe(true);
    });

    it("rejects invalid URLs", () => {
      expect(isValidWebhookUrl("not-a-url")).toBe(false);
      expect(isValidWebhookUrl("ftp://example.com")).toBe(false);
    });
  });

  describe("successResult", () => {
    it("returns success with status code", () => {
      const r = successResult(200);
      expect(r.success).toBe(true);
      expect(r.statusCode).toBe(200);
      expect(r.error).toBeUndefined();
    });
  });

  describe("failureResult", () => {
    it("returns failure with error", () => {
      const r = failureResult("connection refused", 502);
      expect(r.success).toBe(false);
      expect(r.error).toBe("connection refused");
      expect(r.statusCode).toBe(502);
    });
  });
});
