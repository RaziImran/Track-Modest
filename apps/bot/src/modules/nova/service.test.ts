import { describe, it, expect } from "vitest";
import { buildSystemPrompt, resolvePersona, shouldRespond, formatFallback, capReply } from "./service.js";

describe("nova service", () => {
  it("resolvePersona", () => {
    const cfg = (p: any) => ({ enabled: true, name: "Nova", persona: p, customPersona: "x", channels: [], serverKnowledge: "", proactive: false, dailyGuildLimit: 1, perUserDailyLimit: 1 });
    expect(resolvePersona(cfg("friendly_guide"))).toContain("Warm");
    expect(resolvePersona(cfg("custom"))).toBe("x");
  });
  it("shouldRespond", () => {
    const cfg = { enabled: true, name: "Nova", persona: "friendly_guide" as const, customPersona: null, channels: ["c1"], serverKnowledge: "", proactive: false, dailyGuildLimit: 1, perUserDailyLimit: 1 };
    expect(shouldRespond({ message: { authorId: "u", authorIsBot: false, channelId: "c1", content: "hi" }, botId: "b", config: cfg, repliedToBot: false, hasSendMessages: true })).toBe(true);
    expect(shouldRespond({ message: { authorId: "u", authorIsBot: true, channelId: "c1", content: "hi" }, botId: "b", config: cfg, repliedToBot: false, hasSendMessages: true })).toBe(false);
  });
  it("buildSystemPrompt", () => {
    const p = buildSystemPrompt("Warm", "rules", [{ name: "A", userId: "1", text: "hi", ts: 1 }], 3);
    expect(p).toContain("Warm");
    expect(p).toContain("rules");
    expect(p).toContain("bond level 3");
  });
  it("formatFallback", () => expect(formatFallback()).toContain("nap"));
  it("capReply", () => {
    const long = "a".repeat(2000);
    const chunks = capReply(long);
    expect(chunks.length).toBeLessThanOrEqual(2);
  });
});
