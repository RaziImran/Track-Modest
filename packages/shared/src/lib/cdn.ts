/**
 * Discord CDN-only file download validation (§33).
 *
 * Attachments must only be downloaded from Discord CDN hosts:
 * cdn.discordapp.com and media.discordapp.net.
 */
/* global URL */

const DISCORD_CDN_HOSTS = ["cdn.discordapp.com", "media.discordapp.net"];

/** True when `url` points to an allowed Discord CDN host. */
export function isDiscordCdnUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return DISCORD_CDN_HOSTS.includes(parsed.hostname);
  } catch {
    return false;
  }
}
