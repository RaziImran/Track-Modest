// §16.1 Welcome & goodbye — pure service layer tests.
import { describe, it, expect } from "vitest";
import {
  applyTemplateVars,
  formatAccountAge,
  formatMemberCount,
  formatMemberCountOrdinal,
  isUnverified,
  renderGoodbyeData,
  renderWelcomeData,
  shouldSuppressWelcome,
  clearBackgroundCache,
  getCachedBackground,
  setCachedBackground,
} from "./service.js";
import type {
  GoodbyeSettings,
  WelcomeSettings,
  WelcomeRenderInput,
  GoodbyeRenderInput,
} from "./schemas.js";

const baseWelcomeSettings: WelcomeSettings = {
  enabled: true,
  channelId: "ch1",
  message: "Welcome {user}!",
  imageCard: false,
  background: undefined,
  dm: false,
  waitForVerification: false,
};

const baseGoodbyeSettings: GoodbyeSettings = {
  channelId: "ch1",
  message: "Goodbye {user}.",
};

const baseWelcomeInput: WelcomeRenderInput = {
  guildId: "g1",
  guildName: "Test Guild",
  memberCount: 42,
  userId: "u1",
  username: "TestUser",
  accountAgeDays: 30,
  rulesChannelId: "rules",
  inviterId: "inviter1",
  avatarUrl: "https://example.com/avatar.png",
  settings: baseWelcomeSettings,
  isUnverified: false,
  isRaidActive: false,
};

const baseGoodbyeInput: GoodbyeRenderInput = {
  guildName: "Test Guild",
  memberCount: 41,
  userId: "u1",
  username: "TestUser",
  settings: baseGoodbyeSettings,
};

describe("formatMemberCount", () => {
  it("formats numbers with commas", () => {
    expect(formatMemberCount(0)).toBe("0");
    expect(formatMemberCount(999)).toBe("999");
    expect(formatMemberCount(1234)).toBe("1,234");
    expect(formatMemberCount(1234567)).toBe("1,234,567");
  });
});

describe("formatMemberCountOrdinal", () => {
  it("formats ordinals correctly", () => {
    expect(formatMemberCountOrdinal(1)).toBe("1st");
    expect(formatMemberCountOrdinal(2)).toBe("2nd");
    expect(formatMemberCountOrdinal(3)).toBe("3rd");
    expect(formatMemberCountOrdinal(4)).toBe("4th");
    expect(formatMemberCountOrdinal(11)).toBe("11th");
    expect(formatMemberCountOrdinal(12)).toBe("12th");
    expect(formatMemberCountOrdinal(13)).toBe("13th");
    expect(formatMemberCountOrdinal(21)).toBe("21st");
    expect(formatMemberCountOrdinal(22)).toBe("22nd");
    expect(formatMemberCountOrdinal(23)).toBe("23rd");
    expect(formatMemberCountOrdinal(100)).toBe("100th");
    expect(formatMemberCountOrdinal(101)).toBe("101st");
    expect(formatMemberCountOrdinal(111)).toBe("111th");
    expect(formatMemberCountOrdinal(1234)).toBe("1,234th");
  });
});

describe("formatAccountAge", () => {
  it("formats account age correctly", () => {
    expect(formatAccountAge(0)).toBe("less than a day");
    expect(formatAccountAge(1)).toBe("1 day");
    expect(formatAccountAge(2)).toBe("2 days");
    expect(formatAccountAge(30)).toBe("30 days");
  });
});

describe("applyTemplateVars", () => {
  it("replaces template variables", () => {
    const result = applyTemplateVars("Hello {user}, welcome to {server}!", {
      user: "<@123>",
      username: "TestUser",
      server: "Test Guild",
      memberCount: "42",
      memberCountOrdinal: "42nd",
      accountAge: "30 days",
      rulesChannel: "<#rules>",
      inviter: "<@inviter1>",
    });
    expect(result).toBe("Hello <@123>, welcome to Test Guild!");
  });

  it("leaves unknown variables unchanged", () => {
    const result = applyTemplateVars("Hello {unknown}", {
      user: "<@123>",
      username: "TestUser",
      server: "Test Guild",
      memberCount: "42",
      memberCountOrdinal: "42nd",
      accountAge: "30 days",
      rulesChannel: "<#rules>",
      inviter: "<@inviter1>",
    });
    expect(result).toBe("Hello {unknown}");
  });

  it("skips undefined/null values", () => {
    const result = applyTemplateVars("Hello {user} {missing}", {
      user: "<@123>",
      username: "TestUser",
      server: "Test Guild",
      memberCount: "42",
      memberCountOrdinal: "42nd",
      accountAge: "30 days",
      rulesChannel: "<#rules>",
      inviter: "<@inviter1>",
    });
    expect(result).toBe("Hello <@123> {missing}");
  });
});

describe("isUnverified", () => {
  it("returns true for null/undefined", () => {
    expect(isUnverified(null)).toBe(true);
    expect(isUnverified(undefined)).toBe(true);
  });

  it("returns true for non-verified status", () => {
    expect(isUnverified("pending")).toBe(true);
    expect(isUnverified("unverified")).toBe(true);
  });

  it("returns false for verified status", () => {
    expect(isUnverified("verified")).toBe(false);
  });
});

describe("shouldSuppressWelcome", () => {
  it("suppresses when disabled", () => {
    const result = shouldSuppressWelcome({
      welcomeEnabled: false,
      waitForVerification: false,
      isUnverified: false,
      isRaidActive: false,
    });
    expect(result.suppress).toBe(true);
    expect(result.reason).toBe("disabled");
  });

  it("suppresses during raid", () => {
    const result = shouldSuppressWelcome({
      welcomeEnabled: true,
      waitForVerification: false,
      isUnverified: false,
      isRaidActive: true,
    });
    expect(result.suppress).toBe(true);
    expect(result.reason).toBe("raid");
  });

  it("suppresses when unverified and waitForVerification is on", () => {
    const result = shouldSuppressWelcome({
      welcomeEnabled: true,
      waitForVerification: true,
      isUnverified: true,
      isRaidActive: false,
    });
    expect(result.suppress).toBe(true);
    expect(result.reason).toBe("unverified");
  });

  it("does not suppress when all checks pass", () => {
    const result = shouldSuppressWelcome({
      welcomeEnabled: true,
      waitForVerification: true,
      isUnverified: false,
      isRaidActive: false,
    });
    expect(result.suppress).toBe(false);
    expect(result.reason).toBe(null);
  });
});

describe("renderWelcomeData", () => {
  it("renders welcome message with template variables", () => {
    const result = renderWelcomeData({
      ...baseWelcomeInput,
      settings: {
        ...baseWelcomeSettings,
        message: "Welcome {user}! You are member {memberCountOrdinal}.",
      },
    });
    expect(result.send).toBe(true);
    expect(result.content).toBe("Welcome <@u1>! You are member 42nd.");
  });

  it("uses default template when message is undefined", () => {
    const result = renderWelcomeData({
      ...baseWelcomeInput,
      settings: {
        ...baseWelcomeSettings,
        message: undefined,
      },
    });
    expect(result.send).toBe(true);
    expect(result.content).toContain("Welcome <@u1> to Test Guild!");
  });

  it("suppresses when welcome is disabled", () => {
    const result = renderWelcomeData({
      ...baseWelcomeInput,
      settings: {
        ...baseWelcomeSettings,
        enabled: false,
      },
    });
    expect(result.send).toBe(false);
    expect(result.suppressReason).toBe("disabled");
  });

  it("suppresses during raid", () => {
    const result = renderWelcomeData({
      ...baseWelcomeInput,
      isRaidActive: true,
    });
    expect(result.send).toBe(false);
    expect(result.suppressReason).toBe("raid");
  });

  it("suppresses when unverified and waitForVerification is on", () => {
    const result = renderWelcomeData({
      ...baseWelcomeInput,
      isUnverified: true,
      settings: {
        ...baseWelcomeSettings,
        waitForVerification: true,
      },
    });
    expect(result.send).toBe(false);
    expect(result.suppressReason).toBe("unverified");
  });

  it("includes image card settings when enabled", () => {
    const result = renderWelcomeData({
      ...baseWelcomeInput,
      settings: {
        ...baseWelcomeSettings,
        imageCard: true,
        background: "default",
      },
    });
    expect(result.send).toBe(true);
    expect(result.useImageCard).toBe(true);
    expect(result.background).toBe("default");
  });

  it("includes avatar URL when provided", () => {
    const result = renderWelcomeData({
      ...baseWelcomeInput,
      avatarUrl: "https://example.com/avatar.png",
      settings: {
        ...baseWelcomeSettings,
        imageCard: true,
      },
    });
    expect(result.send).toBe(true);
    expect(result.avatarUrl).toBe("https://example.com/avatar.png");
  });
});

describe("renderGoodbyeData", () => {
  it("renders goodbye message with template variables", () => {
    const result = renderGoodbyeData({
      ...baseGoodbyeInput,
      settings: {
        ...baseGoodbyeSettings,
        message: "Goodbye {user}. {server} now has {memberCount} members.",
      },
    });
    expect(result.send).toBe(true);
    expect(result.content).toBe("Goodbye <@u1>. Test Guild now has 41 members.");
  });

  it("uses default template when message is undefined", () => {
    const result = renderGoodbyeData({
      ...baseGoodbyeInput,
      settings: {
        channelId: "ch1",
        message: undefined,
      },
    });
    expect(result.send).toBe(true);
    expect(result.content).toContain("Goodbye <@u1>");
  });

  it("does not send when channelId is undefined", () => {
    const result = renderGoodbyeData({
      ...baseGoodbyeInput,
      settings: {
        channelId: undefined,
        message: "Goodbye!",
      },
    });
    expect(result.send).toBe(false);
  });
});

describe("background cache", () => {
  it("stores and retrieves cached backgrounds", () => {
    clearBackgroundCache();
    const buffer = Buffer.from("test");
    setCachedBackground("test-key", buffer);
    expect(getCachedBackground("test-key")).toBe(buffer);
  });

  it("returns undefined for missing keys", () => {
    clearBackgroundCache();
    expect(getCachedBackground("missing")).toBeUndefined();
  });

  it("clears the cache", () => {
    setCachedBackground("test", Buffer.from("test"));
    clearBackgroundCache();
    expect(getCachedBackground("test")).toBeUndefined();
  });
});