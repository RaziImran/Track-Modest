// §19.1 Social feeds — pure service layer tests.
import { describe, it, expect } from "vitest";
import {
  validateSource,
  validateYouTube,
  validateTwitch,
  validateRss,
  validateReddit,
  youtubeRssUrl,
  redditRssUrl,
  checkFeedLimit,
  renderFeedTemplate,
  decidePost,
  pollIntervalMinutes,
  computeNextPollTime,
  buildFeedMessage,
} from "./service.js";
import { FREE_FEED_LIMIT, type FeedItem } from "./schemas.js";

describe("validateYouTube", () => {
  it("accepts a raw channel id", () => {
    const r = validateYouTube("UCxxxxxxxxxxxxxxxxxxxxxx");
    expect(r.valid).toBe(true);
    expect(r.normalized).toBe("UCxxxxxxxxxxxxxxxxxxxxxx");
  });

  it("extracts channel id from a channel URL", () => {
    const r = validateYouTube("https://www.youtube.com/channel/UCabcdefghijklmnopqrstuv");
    expect(r.valid).toBe(true);
    expect(r.normalized).toBe("UCabcdefghijklmnopqrstuv");
  });

  it("accepts a handle URL", () => {
    const r = validateYouTube("https://www.youtube.com/@SomeHandle");
    expect(r.valid).toBe(true);
  });

  it("rejects garbage", () => {
    expect(validateYouTube("not a channel").valid).toBe(false);
  });
});

describe("validateTwitch", () => {
  it("accepts and lowercases a login", () => {
    const r = validateTwitch("CoolStreamer");
    expect(r.valid).toBe(true);
    expect(r.normalized).toBe("coolstreamer");
  });
  it("rejects too-short logins", () => {
    expect(validateTwitch("ab").valid).toBe(false);
  });
});

describe("validateRss", () => {
  it("accepts an http url", () => {
    expect(validateRss("https://example.com/feed.xml").valid).toBe(true);
  });
  it("rejects non-url", () => {
    expect(validateRss("ftp://x").valid).toBe(false);
    expect(validateRss("nope").valid).toBe(false);
  });
});

describe("validateReddit", () => {
  it("accepts a subreddit name", () => {
    const r = validateReddit("programming");
    expect(r.valid).toBe(true);
    expect(r.normalized).toBe("programming");
  });
  it("extracts from a /r/ url", () => {
    const r = validateReddit("https://www.reddit.com/r/Modest/");
    expect(r.valid).toBe(true);
    expect(r.normalized).toBe("modest");
  });
  it("rejects invalid", () => {
    expect(validateReddit("x").valid).toBe(false);
  });
});

describe("validateSource dispatch", () => {
  it("routes by type", () => {
    expect(validateSource("youtube", "UCxxxxxxxxxxxxxxxxxxxxxx").valid).toBe(true);
    expect(validateSource("twitch", "name").valid).toBe(true);
    expect(validateSource("rss", "https://a.co/f").valid).toBe(true);
    expect(validateSource("reddit", "pics").valid).toBe(true);
  });
});

describe("url builders", () => {
  it("builds youtube rss url", () => {
    expect(youtubeRssUrl("UC123")).toBe(
      "https://www.youtube.com/feeds/videos.xml?channel_id=UC123",
    );
  });
  it("builds reddit rss url", () => {
    expect(redditRssUrl("pics")).toBe("https://www.reddit.com/r/pics/.rss");
  });
});

describe("checkFeedLimit", () => {
  it("allows under the limit", () => {
    expect(checkFeedLimit(0).allowed).toBe(true);
    expect(checkFeedLimit(FREE_FEED_LIMIT - 1).allowed).toBe(true);
  });
  it("blocks at the limit", () => {
    const r = checkFeedLimit(FREE_FEED_LIMIT);
    expect(r.allowed).toBe(false);
    expect(r.limit).toBe(FREE_FEED_LIMIT);
  });
  it("honours a custom (premium) limit", () => {
    expect(checkFeedLimit(7, 10).allowed).toBe(true);
    expect(checkFeedLimit(10, 10).allowed).toBe(false);
  });
  it("clamps negative inputs", () => {
    const r = checkFeedLimit(-5, -1);
    expect(r.current).toBe(0);
    expect(r.limit).toBe(0);
    expect(r.allowed).toBe(false);
  });
});

describe("renderFeedTemplate", () => {
  const vars = { title: "T", url: "U", author: "A" };
  it("substitutes all vars", () => {
    expect(renderFeedTemplate("{title}|{url}|{author}", vars)).toBe("T|U|A");
  });
  it("uses default when template empty", () => {
    expect(renderFeedTemplate("", vars)).toBe("T\nU");
    expect(renderFeedTemplate(null, vars)).toBe("T\nU");
  });
});

describe("decidePost", () => {
  const item: FeedItem = { id: "n1", title: "t", url: "u", author: "a" };
  it("first poll records without posting", () => {
    const d = decidePost({ lastItemId: null }, item);
    expect(d.post).toBe(false);
    expect(d.nextLastItemId).toBe("n1");
  });
  it("same id does not post", () => {
    const d = decidePost({ lastItemId: "n1" }, item);
    expect(d.post).toBe(false);
    expect(d.nextLastItemId).toBe("n1");
  });
  it("new id posts and updates", () => {
    const d = decidePost({ lastItemId: "old" }, item);
    expect(d.post).toBe(true);
    expect(d.nextLastItemId).toBe("n1");
  });
});

describe("poll scheduling", () => {
  it("returns interval per type", () => {
    expect(pollIntervalMinutes("youtube")).toBe(10);
    expect(pollIntervalMinutes("twitch")).toBe(3);
    expect(pollIntervalMinutes("rss")).toBe(15);
    expect(pollIntervalMinutes("reddit")).toBe(15);
  });
  it("computes next poll time", () => {
    const now = new Date("2026-01-01T00:00:00Z");
    expect(computeNextPollTime("youtube", now)).toBe(now.getTime() + 10 * 60_000);
  });
});

describe("buildFeedMessage", () => {
  const item: FeedItem = { id: "1", title: "Hi", url: "http://x", author: "Bob" };
  it("renders content and role ping", () => {
    const r = buildFeedMessage({ message: "{title} by {author}", pingRoleId: "999" }, item);
    expect(r.content).toBe("Hi by Bob");
    expect(r.allowedRoleIds).toEqual(["999"]);
  });
  it("no role ping yields empty allowed list", () => {
    const r = buildFeedMessage({ message: null, pingRoleId: null }, item);
    expect(r.allowedRoleIds).toEqual([]);
    expect(r.content).toBe("Hi\nhttp://x");
  });
});