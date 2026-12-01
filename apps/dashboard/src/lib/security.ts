/**
 * Dashboard security utilities (§33).
 *
 * - `rateLimit`: Redis-backed fixed-window rate limiter (60 req/min/user for
 *   dashboard API routes).
 * - `blockPrivateIp`: SSRF private/loopback/link-local IP-range check.
 * - `cspHeaders`: Content-Security-Policy header object.
 */

import { createRedis, getEnv, loadEnv } from "@modest/shared";

loadEnv("dashboard");

const redis = createRedis(getEnv()["REDIS_URL"]);

/**
 * Fixed-window rate limiter backed by Redis.
 * Returns whether the request is allowed, the remaining requests in the
 * window, and the TTL (ms) until the window resets.
 */
export async function rateLimit(
  identifier: string,
  limit: number,
  windowMs: number,
): Promise<{ allowed: boolean; remaining: number; reset: number }> {
  const key = `rl:${identifier}`;
  const current = await redis.incr(key);
  if (current === 1) {
    await redis.pexpire(key, windowMs);
  }
  const ttl = await redis.pttl(key);
  const remaining = Math.max(0, limit - current);
  return { allowed: current <= limit, remaining, reset: ttl };
}

/** Rate limit applied to dashboard API routes: 60 requests per minute per user. */
export async function rateLimitApi(
  identifier: string,
): Promise<ReturnType<typeof rateLimit>> {
  return rateLimit(identifier, 60, 60_000);
}

/** True when `ip` is a private, loopback, or link-local address (SSRF). */
export function blockPrivateIp(ip: string): boolean {
  if (ip === "::1") return true;
  if (ip.startsWith("fe80:")) return true;
  if (ip.startsWith("10.")) return true;
  if (ip.startsWith("127.")) return true;
  if (ip.startsWith("192.168.")) return true;
  if (ip.startsWith("172.")) {
    const parts = ip.split(".");
    const second = Number(parts[1]);
    if (Number.isInteger(second) && second >= 16 && second <= 31) {
      return true;
    }
  }
  return false;
}

/** Content-Security-Policy for the dashboard (§33). */
export function cspHeaders(): Record<string, string> {
  return {
    "Content-Security-Policy":
      "default-src 'self'; " +
      "script-src 'self'; " +
      "style-src 'self' 'unsafe-inline'; " +
      "img-src 'self' data: https://cdn.discordapp.com https://media.discordapp.net; " +
      "connect-src 'self' https://discord.com; " +
      "frame-ancestors 'none'; " +
      "base-uri 'self'; " +
      "form-action 'self';",
  };
}
