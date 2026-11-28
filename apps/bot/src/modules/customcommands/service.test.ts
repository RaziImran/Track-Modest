// §18.3 Custom commands & auto-responders — pure service layer tests.
import { describe, it, expect } from "vitest";
import {
  applyTemplateVars,
  cooldownRemainingMs,
  coerceCooldown,
  coerceMatchMode,
  filterAutocomplete,
  isOnCooldown,
  normalizeCommandName,
  renderResponseContent,
  responderMatches,
  selectResponder,
  validateCommandName,
  DEFAULT_COOLDOWN_SEC,
  TEMPLATE_VARIABLES,
} from "./service.js";
import { isRe2Available } from "./safeRegex.js";
import type { CustomCommandVars, MatchMode } from "./schemas.js";

const baseVars: CustomCommandVars = {
  user: "<@u1>",
  username: "tester",
  server: "Test Guild",
  memberCount: "1,234",
  memberCountOrdinal: "1,234th",
  accountAge: "30 days",
  rulesChannel: "<#rules>",
  inviter: "<@inv>",
  args: "foo bar",
  channel: "<#chan>",
};

describe("validateCommandName", () => {
  it("accepts valid lowercase names", () => {
    expect(validateCommandName("mycommand")).toEqual({ valid: true, error: null });
    expect(validateCommandName("a_b-c123")).toEqual({ valid: true, error: null });
  });
  it("normalises case and trims", () => {
    expect(validateCommandName("  MyCmd  ")).toEqual({ valid: true, error: null });
  });
  it("rejects empty", () => {
    expect(validateCommandName("   ").valid).toBe(false);
    expect(validateCommandName("   ").error).toBe("empty");
  });
  it("rejects too long", () => {
    const long = "a".repeat(33);
    expect(validateCommandName(long).error).toBe("tooLong");
  });
  it("rejects invalid characters", () => {
    expect(validateCommandName("bad name!").error).toBe("invalidChars");
    expect(validateCommandName("no@allowed").error).toBe("invalidChars");
  });
});

describe("normalizeCommandName", () => {
  it("lowercases and trims", () => {
    expect(normalizeCommandName("  Hello  ")).toBe("hello");
  });
});

describe("applyTemplateVars", () => {
  it("replaces static variables", () => {
    const out = applyTemplateVars("Hi {user}, welcome to {server}!", baseVars);
    expect(out).toBe("Hi <@u1>, welcome to Test Guild!");
  });
  it("replaces args and channel", () => {
    const out = applyTemplateVars("args={args} in {channel}", baseVars);
    expect(out).toBe("args=foo bar in <#chan>");
  });
  it("picks a random option deterministically", () => {
    const out = applyTemplateVars("{random:a|b|c}", baseVars, { random: () => 0 });
    expect(out).toBe("a");
    const out2 = applyTemplateVars("{random:a|b|c}", baseVars, { random: () => 0.99 });
    expect(out2).toBe("c");
  });
  it("random handles middle index", () => {
    const out = applyTemplateVars("{random:a|b|c}", baseVars, { random: () => 0.5 });
    expect(out).toBe("b");
  });
  it("leaves unknown tokens intact", () => {
    const out = applyTemplateVars("{unknown} {user}", baseVars);
    expect(out).toBe("{unknown} <@u1>");
  });
  it("skips null/undefined values", () => {
    const vars = { ...baseVars, username: undefined as unknown as string };
    const out = applyTemplateVars("{username}-{user}", vars);
    expect(out).toBe("{username}-<@u1>");
  });
});

describe("renderResponseContent", () => {
  it("returns empty string when no content", () => {
    expect(renderResponseContent({}, baseVars)).toBe("");
  });
  it("renders content with vars", () => {
    expect(renderResponseContent({ content: "Hey {user}" }, baseVars)).toBe("Hey <@u1>");
  });
});

describe("coerceMatchMode", () => {
  it("passes through known modes", () => {
    for (const m of ["exact", "contains", "startsWith", "regex"] as MatchMode[]) {
      expect(coerceMatchMode(m)).toBe(m);
    }
  });
  it("defaults unknown to exact", () => {
    expect(coerceMatchMode("weird")).toBe("exact");
  });
});

describe("responderMatches", () => {
  const base = { id: 1, trigger: "hello", matchMode: "exact" as MatchMode, allowedRoles: [] };
  it("exact matches whole content", () => {
    expect(responderMatches(base, { content: "hello", memberRoleIds: [] })).toBe(true);
    expect(responderMatches(base, { content: "hello there", memberRoleIds: [] })).toBe(false);
  });
  it("contains matches substring", () => {
    const r = { ...base, matchMode: "contains" as MatchMode };
    expect(responderMatches(r, { content: "well hello there", memberRoleIds: [] })).toBe(true);
    expect(responderMatches(r, { content: "nope", memberRoleIds: [] })).toBe(false);
  });
  it("startsWith matches prefix", () => {
    const r = { ...base, trigger: "hey", matchMode: "startsWith" as MatchMode };
    expect(responderMatches(r, { content: "hey you", memberRoleIds: [] })).toBe(true);
    expect(responderMatches(r, { content: "oh hey", memberRoleIds: [] })).toBe(false);
  });
  it("regex matches pattern", () => {
    const r = { ...base, trigger: "^foo\\d+$", matchMode: "regex" as MatchMode };
    expect(responderMatches(r, { content: "foo123", memberRoleIds: [] })).toBe(true);
    expect(responderMatches(r, { content: "barfoo123", memberRoleIds: [] })).toBe(false);
  });
  it("regex invalid pattern is a non-match", () => {
    const r = { ...base, trigger: "([", matchMode: "regex" as MatchMode };
    expect(responderMatches(r, { content: "anything", memberRoleIds: [] })).toBe(false);
  });
  it("role restriction blocks non-members", () => {
    const r = { ...base, allowedRoles: ["admin"] };
    expect(responderMatches(r, { content: "hello", memberRoleIds: ["user"] })).toBe(false);
    expect(responderMatches(r, { content: "hello", memberRoleIds: ["admin"] })).toBe(true);
  });
});

describe("selectResponder", () => {
  it("returns first match in order", () => {
    const responders = [
      { id: 1, trigger: "a", matchMode: "exact" as MatchMode, allowedRoles: [] },
      { id: 2, trigger: "a", matchMode: "exact" as MatchMode, allowedRoles: [] },
    ];
    const sel = selectResponder(responders, { content: "a", memberRoleIds: [] });
    expect(sel.matched).toBe(true);
    expect(sel.responder?.id).toBe(1);
  });
  it("returns no match when none apply", () => {
    const sel = selectResponder(
      [{ id: 1, trigger: "x", matchMode: "exact" as MatchMode, allowedRoles: [] }],
      { content: "y", memberRoleIds: [] },
    );
    expect(sel.matched).toBe(false);
    expect(sel.responder).toBeNull();
  });
});

describe("cooldown", () => {
  it("no cooldown when never used", () => {
    expect(cooldownRemainingMs(null, Date.now(), 30)).toBe(0);
    expect(isOnCooldown(undefined, Date.now(), 30)).toBe(false);
  });
  it("computes remaining ms", () => {
    const now = 10_000;
    const last = 5_000;
    expect(cooldownRemainingMs(last, now, 30)).toBe(25_000);
  });
  it("zero when elapsed", () => {
    const now = 60_000;
    const last = 5_000;
    expect(cooldownRemainingMs(last, now, 30)).toBe(0);
    expect(isOnCooldown(last, now, 30)).toBe(false);
  });
  it("accepts Date objects", () => {
    const now = new Date(10_000);
    const last = new Date(5_000);
    expect(cooldownRemainingMs(last, now, 30)).toBe(25_000);
  });
  it("on cooldown true while remaining", () => {
    expect(isOnCooldown(5_000, 6_000, 30)).toBe(true);
  });
});

describe("filterAutocomplete", () => {
  it("filters by substring, case-insensitive", () => {
    const names = ["Alpha", "beta", "alphabet"];
    expect(filterAutocomplete(names, "ALP")).toEqual(["Alpha", "alphabet"]);
  });
  it("returns all (capped) for empty query", () => {
    const names = Array.from({ length: 30 }, (_, i) => `cmd${i}`);
    expect(filterAutocomplete(names, "").length).toBe(25);
  });
  it("respects custom limit", () => {
    const names = ["a", "b", "c"];
    expect(filterAutocomplete(names, "", 2)).toEqual(["a", "b"]);
  });
});

describe("coerceCooldown", () => {
  it("clamps and truncates numbers", () => {
    expect(coerceCooldown(45.9)).toBe(45);
    expect(coerceCooldown(-5)).toBe(0);
    expect(coerceCooldown(99999)).toBe(3600);
  });
  it("defaults for non-numbers", () => {
    expect(coerceCooldown("nope")).toBe(DEFAULT_COOLDOWN_SEC);
    expect(coerceCooldown(undefined)).toBe(DEFAULT_COOLDOWN_SEC);
  });
});

describe("constants", () => {
  it("default cooldown is 30s per spec", () => {
    expect(DEFAULT_COOLDOWN_SEC).toBe(30);
  });
  it("exposes template variable list", () => {
    expect(TEMPLATE_VARIABLES).toContain("args");
    expect(TEMPLATE_VARIABLES).toContain("channel");
  });
});

describe("isRe2Available", () => {
  it("returns a boolean without throwing", () => {
    expect(typeof isRe2Available()).toBe("boolean");
  });
});