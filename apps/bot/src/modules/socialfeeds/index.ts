// §19.1 Social feeds — module wiring: /feed command + BullMQ feed-poll registration.
import { Queue } from "bullmq";
import { registerCommand } from "../../core/commandRegistry.js";
import { feedCommand } from "./commands/feed.js";
import { pollByType } from "./jobs.js";
import { socialFeedsRepository } from "./repository.js";
import type { FeedParser, FeedFetcher, PollDeps } from "./jobs.js";
import type { FeedRecord } from "./schemas.js";

registerCommand(feedCommand, import.meta.url);

export const FEED_POLL_QUEUE = "socialfeeds:poll";
export const FEED_POLL_JOB = "feed:poll";

export interface FeedPollJobData {
  feedId: number;
}

/** Create (or reuse) the BullMQ queue that drives feed polling. */
export function createFeedPollQueue(redisUrl: string): Queue<FeedPollJobData> {
  return new Queue<FeedPollJobData>(FEED_POLL_QUEUE, {
    connection: { url: redisUrl },
  });
}

/** Schedule a single feed poll job (used on add and by the recurring scheduler). */
export async function scheduleFeedPoll(
  feedId: number,
  redisUrl: string,
  delayMs = 0,
): Promise<string | undefined> {
  const queue = createFeedPollQueue(redisUrl);
  try {
    const job = await queue.add(FEED_POLL_JOB, { feedId }, { delay: Math.max(0, delayMs) });
    return job.id;
  } finally {
    await queue.close();
  }
}

/**
 * Default fetcher/parser wiring. `rss-parser` is intentionally not a hard
 * dependency: callers inject a parser (e.g. wrapping rss-parser) at worker start.
 * When none is supplied the poll is a no-op that reschedules.
 */
export function buildDefaultDeps(fetch: FeedFetcher, parser: FeedParser): PollDeps {
  return { fetch, parser };
}

/**
 * Worker entry: poll one feed by id, persist lastItemId, and return items to post.
 * The caller is responsible for sending `toPost` to the feed channel with an
 * explicit `allowedMentions.roles` for the optional role ping (§19.1).
 */
export async function runFeedPoll(
  feedId: number,
  deps: PollDeps,
): Promise<{ feed: FeedRecord; toPost: import("./schemas.js").FeedItem[]; nextPollAt: number } | null> {
  const feed = await socialFeedsRepository.get(feedId);
  if (!feed) return null;
  const result = await pollByType(feed, deps, (id, lastItemId) =>
    socialFeedsRepository.setLastItemId(id, lastItemId),
  );
  return { feed, toPost: result.toPost, nextPollAt: result.nextPollAt };
}

export { feedCommand };
export { socialFeedsRepository };
export {
  pollByType,
  pollYouTube,
  pollTwitch,
  pollRss,
  pollReddit,
  renderItemMessage,
} from "./jobs.js";
export * from "./service.js";
export type { FeedType, FeedRecord, FeedItem } from "./schemas.js";