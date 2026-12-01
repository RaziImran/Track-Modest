/**
 * SSRF protection (§33).
 *
 * Validates outbound URLs used by feeds/webhooks:
 * - only http:/https: schemes are permitted
 * - the hostname is resolved via DNS and every resolved address is checked
 *   against private/loopback/link-local ranges (10.x, 172.16-31.x, 192.168.x,
 *   127.x, ::1, fe80::/10); any private address rejects the URL
 *
 * Companion `fetchSecure` enforces a 5 s timeout and a 2 MB response cap.
 */
/* global URL, RequestInit, Response, AbortController, setTimeout, fetch, clearTimeout */

import dns from "node:dns";

/** Maximum time (ms) an outbound fetch may take before being aborted. */
export const SSRF_TIMEOUT_MS = 5000;

/** Maximum response body size (bytes) accepted from an outbound fetch. */
export const SSRF_MAX_RESPONSE_BYTES = 2 * 1024 * 1024;

const LOOPBACK_V6 = "::1";
const LINK_LOCAL_V6 = "fe80:";
const PRIVATE_V4_10 = "10.";
const LOOPBACK_V4 = "127.";
const PRIVATE_V4_192 = "192.168.";
const PRIVATE_V4_172_PREFIX = "172.";

type LookupResult =
  | { address: string; family: number }
  | { address: string; family: number }[];

/** True when `ip` is a private, loopback, or link-local address. */
export function isPrivateIp(ip: string): boolean {
  if (ip === LOOPBACK_V6) return true;
  if (ip.startsWith(LINK_LOCAL_V6)) return true;
  if (ip.startsWith(PRIVATE_V4_10)) return true;
  if (ip.startsWith(LOOPBACK_V4)) return true;
  if (ip.startsWith(PRIVATE_V4_192)) return true;
  if (ip.startsWith(PRIVATE_V4_172_PREFIX)) {
    const parts = ip.split(".");
    const second = Number(parts[1]);
    if (Number.isInteger(second) && second >= 16 && second <= 31) {
      return true;
    }
  }
  return false;
}

function addressesOf(result: LookupResult): string[] {
  if (Array.isArray(result)) {
    return result.map((entry) => entry.address);
  }
  return [result.address];
}

/**
 * Validates an outbound URL for SSRF safety.
 * Throws when the scheme is not http/https or when any resolved address is
 * private/loopback/link-local. Returns the parsed URL on success.
 */
export async function validateUrl(input: string): Promise<URL> {
  const url = new URL(input);
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error(
      `Unsupported protocol for SSRF-safe URL: ${url.protocol}`,
    );
  }

  const lookup = await dns.promises.lookup(url.hostname, { all: true });
  for (const ip of addressesOf(lookup)) {
    if (isPrivateIp(ip)) {
      throw new Error(`Private IP address blocked: ${ip}`);
    }
  }
  return url;
}

/**
 * Fetch a URL with SSRF validation, a 5 s timeout, and a 2 MB response cap.
 * Throws on validation failure, timeout, or oversized response.
 */
export async function fetchSecure(
  input: string,
  init: RequestInit = {},
): Promise<Response> {
  await validateUrl(input);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), SSRF_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }

  const contentLength = response.headers.get("content-length");
  if (contentLength !== null) {
    const size = Number(contentLength);
    if (!Number.isNaN(size) && size > SSRF_MAX_RESPONSE_BYTES) {
      response.body?.cancel();
      throw new Error(
        `Response exceeds ${SSRF_MAX_RESPONSE_BYTES} bytes`,
      );
    }
  }

  // Enforce the cap on the actual body too; headers can be absent or lie.
  const chunks: Uint8Array[] = [];
  let total = 0;
  const reader = response.body?.getReader();
  if (!reader) {
    return response;
  }
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      total += value.byteLength;
      if (total > SSRF_MAX_RESPONSE_BYTES) {
        reader.cancel();
        throw new Error(
          `Response exceeds ${SSRF_MAX_RESPONSE_BYTES} bytes`,
        );
      }
    }
  }

  return new Response(Buffer.concat(chunks), {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  });
}
