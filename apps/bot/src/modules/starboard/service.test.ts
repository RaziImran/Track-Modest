import { describe, it, expect } from "vitest";
import * as S from "./service.js";

describe("starboard service", () => {
  it("getDefaultThreshold", () => {
    expect(S.getDefaultThreshold("TINY")).toBe(2);
    expect(S.getDefaultThreshold("SMALL")).toBe(3);
    expect(S.getDefaultThreshold("MEDIUM")).toBe(5);
    expect(S.getDefaultThreshold("LARGE")).toBe(8);
    expect(S.getDefaultThreshold("MASSIVE")).toBe(12);
  });
  it("shouldTrackReaction", () => {
    expect(S.shouldTrackReaction("⭐", "⭐")).toBe(true);
    expect(S.shouldTrackReaction("❤️", "⭐")).toBe(false);
  });
  it("shouldIgnoreChannel", () => {
    expect(S.shouldIgnoreChannel({ nsfw: true }, true)).toBe(true);
    expect(S.shouldIgnoreChannel({ nsfw: true }, false)).toBe(false);
    expect(S.shouldIgnoreChannel({ nsfw: false }, true)).toBe(false);
  });
  it("computeStarCount", () => {
    const r = [{ emoji: "⭐", count: 3, me: false }];
    expect(S.computeStarCount(r, "⭐", true)).toBe(3);
    expect(S.computeStarCount(r, "⭐", false, "author", ["author"])).toBe(2);
    expect(S.computeStarCount([], "⭐", false)).toBe(0);
  });
  it("shouldPostToStarboard", () => {
    expect(S.shouldPostToStarboard(5, 5)).toBe(true);
    expect(S.shouldPostToStarboard(4, 5)).toBe(false);
  });
  it("shouldRemoveFromStarboard", () => {
    expect(S.shouldRemoveFromStarboard(3, 5)).toBe(true);
    expect(S.shouldRemoveFromStarboard(4, 5)).toBe(false);
  });
  it("buildStarboardEmbed", () => {
    const e = S.buildStarboardEmbed({ id: "1", authorId: "2", content: "hi", channelId: "c", jumpLink: "j" }, 5, "⭐");
    expect(e.description).toBe("hi");
    expect(e.footer).toBe("⭐ 5");
  });
});
