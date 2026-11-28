// §19.1 Social feeds polling jobs — one handler per source type.
// Network + parsing are injected so the orchestration stays testable and the
// module does not hard-depend on `rss-parser` (parsed via an injected parser).
// Each job: fetch newest item, apply the dedup decision, persist lastItemId,
// and return the items that should be posted (the worker performs the send).
import {
  buildFeedMessage,
  computeNextPollTime,
  decidePost,
  redditRssUrl,
  youtubeRssUrl,
} from "./service.js";
import type { FeedItem, FeedRecord } from "./schemas.js";

/** Minimal parser output shape shared by rss/atom/reddit/youtube feeds. */
export interface ParsedFeed {
  items: Array<{
    id?: string | null;
    title?: string | null;
    link?: string | null;
    author?: string | null;
    isoDate?: string | null;
  }>;
}

export type FeedParser = (xml: string) => ParsedFeed;
export type FeedFetcher = (url: string) => Promise<string>;

export interface PollDeps {
  fetch: FeedFetcher;
  parser: FeedParser;
}

export interface PollResult {
  feedId: number;
  /** Items the worker should post (already deduped). */
  toPost: FeedItem[];
  /** The lastItemId to persist. */
  nextLastItemId: string | null;
  /** Next poll time (ms since epoch). */
  nextPollAt: number;
  error?: string;
}

/** Resolve the concrete fetch url + newest item id from a parser result. */
function newestItem(parsed: ParsedFeed): FeedItem | null {
  const first = parsed.items[0];
  if (!first) return null;
  const id = first.id ?? first.link ?? first.isoDate ?? first.title ?? null;
  if (!id) return null;
  return {
    id: String(id),
    title: first.title ?? "",
    url: first.link ?? "",
    author: first.author ?? "",
  };
}

/** Core poll routine shared by all feed types (fetch → parse → dedup → persist). */
export async function pollFeed(
  feed: FeedRecord,
  url: string,
  deps: PollDeps,
  persist: (feedId: number, lastItemId: string) => Promise<void>,
): Promise<PollResult> {
  const nextPollAt = computeNextPollTime(feed.type);
  try {
    const xml = await deps.fetch(url);
    const parsed = deps.parser(xml);
    const item = newestItem(parsed);
    if (!item) {
      return { feedId: feed.id, toPost: [], nextLastItemId: feed.lastItemId, nextPollAt };
    }
    const decision = decidePost(feed, item);
    if (decision.nextLastItemId !== feed.lastItemId) {
      await persist(feed.id, decision.nextLastItemId);
    }
    const toPost: FeedItem[] = decision.post ? [item] : [];
    return { feedId: feed.id, toPost, nextLastItemId: decision.nextLastItemId, nextPollAt };
  } catch (err) {
    return {
      feedId: feed.id,
      toPost: [],
      nextLastItemId: feed.lastItemId,
      nextPollAt,
      error: err instanceof Error ? err.message : "pollFailed",
    };
  }
}

// ───────────────────────────── Per-type jobs (§19.1) ─────────────────────────────

/** YouTube: public RSS feed, polled every 10 min. */
export function pollYouTube(
  feed: FeedRecord,
  deps: PollDeps,
  persist: (feedId: number, lastItemId: string) => Promise<void>,
): Promise<PollResult> {
  return pollFeed(feed, youtubeRssUrl(feed.source), deps, persist);
}

/** Reddit: subreddit .rss feed, polled every 15 min. */
export function pollReddit(
  feed: FeedRecord,
  deps: PollDeps,
  persist: (feedId: number, lastItemId: string) => Promise<void>,
): Promise<PollResult> {
  return pollFeed(feed, redditRssUrl(feed.source), deps, persist);
}

/** RSS/Atom: any URL, polled every 15 min. */
export function pollRss(
  feed: FeedRecord,
  deps: PollDeps,
  persist: (feedId: number, lastItemId: string) => Promise<void>,
): Promise<PollResult> {
  return pollFeed(feed, feed.source, deps, persist);
}

/**
 * Twitch: Helix API, polled every 3 min as fallback (EventSub preferred).
 * The Helix `streams` endpoint returns `data[0].id` as the live stream id and
 * `data[0].title` / `user_name` for the template. `fetch` is expected to return
 * the JSON body; `parser` is unused for Twitch (kept for a uniform signature).
 */
export async function pollTwitch(
  feed: FeedRecord,
  deps: PollDeps,
  persist: (feedId: number, lastItemId: string) => Promise<void>,
): Promise<PollResult> {
  const nextPollAt = computeNextPollTime(feed.type);
  try {
    const body = await deps.fetch(`https://api.twitch.tv/helix/streams?user_login=${encodeURIComponent(feed.source)}`);
    const json = JSON.parse(body) as {
      data?: Array<{ id: string; title?: string; user_name?: string }>;
    };
    const stream = json.data?.[0];
    if (!stream?.id) {
      // Not live → nothing to post, keep lastItemId.
      return { feedId: feed.id, toPost: [], nextLastItemId: feed.lastItemId, nextPollAt };
    }
    const item: FeedItem = {
      id: stream.id,
      title: stream.title ?? "",
      url: `https://www.twitch.tv/${feed.source}`,
      author: stream.user_name ?? feed.source,
    };
    const decision = decidePost(feed, item);
    if (decision.nextLastItemId !== feed.lastItemId) {
      await persist(feed.id, decision.nextLastItemId);
    }
    const toPost: FeedItem[] = decision.post ? [item] : [];
    return { feedId: feed.id, toPost, nextLastItemId: decision.nextLastItemId, nextPollAt };
  } catch (err) {
    return {
      feedId: feed.id,
      toPost: [],
      nextLastItemId: feed.lastItemId,
      nextPollAt,
      error: err instanceof Error ? err.message : "pollFailed",
    };
  }
}

/** Dispatch to the correct per-type poll job. */
export function pollByType(
  feed: FeedRecord,
  deps: PollDeps,
  persist: (feedId: number, lastItemId: string) => Promise<void>,
): Promise<PollResult> {
  switch (feed.type) {
    case "youtube":
      return pollYouTube(feed, deps, persist);
    case "reddit":
      return pollReddit(feed, deps, persist);
    case "rss":
      return pollRss(feed, deps, persist);
    case "twitch":
      return pollTwitch(feed, deps, persist);
    default:
      return Promise.resolve({
        feedId: feed.id,
        toPost: [],
        nextLastItemId: feed.lastItemId,
        nextPollAt: computeNextPollTime(feed.type),
        error: "invalidType",
      });
  }
}

/** Render the message payload for an item (template + explicit allowed role). */
export function renderItemMessage(feed: FeedRecord, item: FeedItem): { content: string; allowedRoleIds: string[] } {
  return buildFeedMessage(feed, item);
}