// §19.1 Social feeds — pure service layer (NO discord.js imports).
// Source validation, template rendering, dedup decisions, poll scheduling,
// and the per-guild feed limit. All functions are deterministic and unit-tested.
import {
  FEED_POLL_MINUTES,
  FREE_FEED_LIMIT,
  type FeedDecision,
  type FeedItem,
  type FeedRecord,
  type FeedTemplateVars,
  type FeedType,
  type SourceValidation,
} from "./schemas.js";

// ───────────────────────────── Source validation (§19.1) ─────────────────────────────

const YT_CHANNEL_ID_RE = /^UC[\w-]{22}$/;
const YT_CHANNEL_URL_RE = /^https?:\/\/(?:www\.)?youtube\.com\/channel\/(UC[\w-]{22})\/?$/;
const YT_HANDLE_URL_RE = /^https?:\/\/(?:www\.)?youtube\.com\/@([\w.-]+)\/?$/;
const TWITCH_LOGIN_RE = /^[A-Za-z0-9_]{3,25}$/;
const REDDIT_SUBREDDIT_RE = /^[A-Za-z0-9_]{2,21}$/;
const REDDIT_URL_RE = /^https?:\/\/(?:www\.)?reddit\.com\/r\/([A-Za-z0-9_]{2,21})\/?$/;

/** YouTube RSS feed url from a channel id (spec §19.1). */
export function youtubeRssUrl(channelId: string): string {
  return `https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`;
}

/** Reddit .rss feed url from a subreddit name (spec §19.1). */
export function redditRssUrl(subreddit: string): string {
  return `https://www.reddit.com/r/${subreddit}/.rss`;
}

function isHttpUrl(value: string): boolean {
  try {
    const u = new globalThis.URL(value);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

/** Validate + normalise a YouTube source (channel URL, handle URL, or raw id). */
export function validateYouTube(source: string): SourceValidation {
  const value = source.trim();
  if (YT_CHANNEL_ID_RE.test(value)) {
    return { valid: true, normalized: value };
  }
  const channelMatch = value.match(YT_CHANNEL_URL_RE);
  if (channelMatch?.[1]) {
    return { valid: true, normalized: channelMatch[1] };
  }
  if (YT_HANDLE_URL_RE.test(value)) {
    // Handles cannot be resolved to a channel id without the API; accept the URL
    // as the stored source — the poll job resolves it at runtime.
    return { valid: true, normalized: value };
  }
  return { valid: false, error: "invalidYouTube" };
}

/** Validate a Twitch channel login. */
export function validateTwitch(source: string): SourceValidation {
  const value = source.trim();
  if (TWITCH_LOGIN_RE.test(value)) {
    return { valid: true, normalized: value.toLowerCase() };
  }
  return { valid: false, error: "invalidTwitch" };
}

/** Validate an RSS/Atom source (any http(s) URL). */
export function validateRss(source: string): SourceValidation {
  const value = source.trim();
  if (isHttpUrl(value)) {
    return { valid: true, normalized: value };
  }
  return { valid: false, error: "invalidRss" };
}

/** Validate a Reddit source (subreddit name or .rss /r/ url). */
export function validateReddit(source: string): SourceValidation {
  const value = source.trim();
  if (REDDIT_SUBREDDIT_RE.test(value)) {
    return { valid: true, normalized: value.toLowerCase() };
  }
  const urlMatch = value.match(REDDIT_URL_RE);
  if (urlMatch?.[1]) {
    return { valid: true, normalized: urlMatch[1].toLowerCase() };
  }
  return { valid: false, error: "invalidReddit" };
}

/** Dispatch source validation by feed type. */
export function validateSource(type: FeedType, source: string): SourceValidation {
  switch (type) {
    case "youtube":
      return validateYouTube(source);
    case "twitch":
      return validateTwitch(source);
    case "rss":
      return validateRss(source);
    case "reddit":
      return validateReddit(source);
    default:
      return { valid: false, error: "invalidType" };
  }
}

// ───────────────────────────── Per-guild limit (§19.1) ─────────────────────────────

export interface LimitCheck {
  allowed: boolean;
  limit: number;
  current: number;
}

/** Enforce the per-guild feed limit (5 free; premium may raise `limit`). */
export function checkFeedLimit(currentCount: number, limit: number = FREE_FEED_LIMIT): LimitCheck {
  const effective = Math.max(0, Math.trunc(limit));
  const current = Math.max(0, Math.trunc(currentCount));
  return { allowed: current < effective, limit: effective, current };
}

// ───────────────────────────── Template rendering (§19.1) ─────────────────────────────

const DEFAULT_TEMPLATE = "{title}\n{url}";

/** Substitute {title}/{url}/{author} in a feed template. */
export function renderFeedTemplate(template: string | null | undefined, vars: FeedTemplateVars): string {
  const source = template && template.trim().length > 0 ? template : DEFAULT_TEMPLATE;
  let result = source;
  result = result.split("{title}").join(vars.title);
  result = result.split("{url}").join(vars.url);
  result = result.split("{author}").join(vars.author);
  return result;
}

// ───────────────────────────── Dedup decision (§19.1) ─────────────────────────────

/**
 * Decide whether a polled item should be posted.
 * - First poll (no lastItemId): record newest WITHOUT posting (no flood of old posts).
 * - Otherwise post only when the item id differs from the stored lastItemId.
 */
export function decidePost(feed: Pick<FeedRecord, "lastItemId">, item: FeedItem): FeedDecision {
  if (!feed.lastItemId) {
    return { post: false, nextLastItemId: item.id };
  }
  if (item.id === feed.lastItemId) {
    return { post: false, nextLastItemId: feed.lastItemId };
  }
  return { post: true, nextLastItemId: item.id };
}

// ───────────────────────────── Poll scheduling (§19.1) ─────────────────────────────

/** Default poll interval in minutes for a feed type. */
export function pollIntervalMinutes(type: FeedType): number {
  return FEED_POLL_MINUTES[type];
}

/** Compute the next poll time (ms since epoch) from now + the type's interval. */
export function computeNextPollTime(type: FeedType, now: Date = new Date()): number {
  return now.getTime() + FEED_POLL_MINUTES[type] * 60_000;
}

/** Build the message payload content for a feed item (template + optional role ping). */
export function buildFeedMessage(
  feed: Pick<FeedRecord, "message" | "pingRoleId">,
  item: FeedItem,
): { content: string; allowedRoleIds: string[] } {
  const content = renderFeedTemplate(feed.message, {
    title: item.title,
    url: item.url,
    author: item.author,
  });
  const allowedRoleIds = feed.pingRoleId ? [feed.pingRoleId] : [];
  return { content, allowedRoleIds };
}