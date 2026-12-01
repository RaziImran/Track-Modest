import { describe, it, expect } from "vitest";
import { isDiscordCdnUrl } from "./cdn.js";

describe("isDiscordCdnUrl", () => {
  it("returns true for cdn.discordapp.com attachment URLs", () => {
    expect(
      isDiscordCdnUrl(
        "https://cdn.discordapp.com/attachments/123/456/file.png",
      ),
    ).toBe(true);
    expect(
      isDiscordCdnUrl("https://cdn.discordapp.com/avatars/123/456.png"),
    ).toBe(true);
  });

  it("returns true for media.discordapp.net URLs", () => {
    expect(
      isDiscordCdnUrl("https://media.discordapp.net/attachments/123/456.png"),
    ).toBe(true);
  });

  it("returns false for non-Discord hosts", () => {
    expect(isDiscordCdnUrl("https://evil.com/attachments/123")).toBe(false);
    expect(isDiscordCdnUrl("https://cdn.discordapp.evil.com/x")).toBe(false);
    expect(isDiscordCdnUrl("https://discord.com/api/guilds/1")).toBe(false);
    expect(isDiscordCdnUrl("http://cdn.discordapp.com/x")).toBe(true);
  });

  it("returns false for invalid URLs", () => {
    expect(isDiscordCdnUrl("not-a-url")).toBe(false);
    expect(isDiscordCdnUrl("")).toBe(false);
  });
});
