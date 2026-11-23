// §16.2 Auto-roles — pure decision logic tests.
import { describe, it, expect } from "vitest";
import {
  decideAutoRoles,
  parseRoleIds,
  parseDelayMinutes,
  defaultAutoRoleSettings,
  type AutoRoleDecisionInput,
} from "./autoroles.js";

function baseInput(
  overrides: Partial<AutoRoleDecisionInput> = {},
): AutoRoleDecisionInput {
  return {
    settings: { ...defaultAutoRoleSettings, ...overrides.settings },
    audience: overrides.audience ?? "human",
    verificationGateOn: overrides.verificationGateOn ?? false,
    raidActive: overrides.raidActive ?? false,
    now: overrides.now ?? new Date("2026-01-01T00:00:00Z"),
    joinedAt: overrides.joinedAt ?? new Date("2026-01-01T00:00:00Z"),
  };
}

describe("decideAutoRoles (§16.2)", () => {
  it("assigns on-join roles to a human immediately when configured", () => {
    const d = decideAutoRoles(
      baseInput({ settings: { ...defaultAutoRoleSettings, onJoin: ["r1", "r2"] } }),
    );
    expect(d.assign).toBe(true);
    expect(d.roleIds).toEqual(["r1", "r2"]);
    expect(d.deferReason).toBeNull();
  });

  it("assigns bot roles to a bot", () => {
    const d = decideAutoRoles(
      baseInput({
        audience: "bot",
        settings: { ...defaultAutoRoleSettings, bots: ["b1"] },
      }),
    );
    expect(d.assign).toBe(true);
    expect(d.roleIds).toEqual(["b1"]);
  });

  it("does not assign when no roles are configured", () => {
    const d = decideAutoRoles(baseInput());
    expect(d.assign).toBe(false);
    expect(d.roleIds).toEqual([]);
    expect(d.deferReason).toBeNull();
  });

  it("defers human roles when the verification gate is on", () => {
    const d = decideAutoRoles(
      baseInput({
        verificationGateOn: true,
        settings: { ...defaultAutoRoleSettings, onJoin: ["r1"] },
      }),
    );
    expect(d.assign).toBe(false);
    expect(d.deferReason).toBe("verification");
    expect(d.roleIds).toEqual(["r1"]);
  });

  it("does not defer bot roles for the verification gate", () => {
    const d = decideAutoRoles(
      baseInput({
        audience: "bot",
        verificationGateOn: true,
        settings: { ...defaultAutoRoleSettings, bots: ["b1"] },
      }),
    );
    expect(d.assign).toBe(true);
    expect(d.roleIds).toEqual(["b1"]);
  });

  it("defers during a raid", () => {
    const d = decideAutoRoles(
      baseInput({
        raidActive: true,
        settings: { ...defaultAutoRoleSettings, onJoin: ["r1"] },
      }),
    );
    expect(d.assign).toBe(false);
    expect(d.deferReason).toBe("raid");
  });

  it("defers when the delay has not elapsed and reports remaining ms", () => {
    const now = new Date("2026-01-01T00:00:00Z");
    const joinedAt = new Date("2026-01-01T00:00:00Z"); // 0 elapsed
    const d = decideAutoRoles(
      baseInput({
        now,
        joinedAt,
        settings: { ...defaultAutoRoleSettings, onJoin: ["r1"], delayMinutes: 10 },
      }),
    );
    expect(d.assign).toBe(false);
    expect(d.deferReason).toBe("delay");
    expect(d.delayMs).toBe(10 * 60_000);
  });

  it("assigns when the delay has fully elapsed", () => {
    const joinedAt = new Date("2026-01-01T00:00:00Z");
    const now = new Date("2026-01-01T00:10:00Z"); // 10 min later
    const d = decideAutoRoles(
      baseInput({
        now,
        joinedAt,
        settings: { ...defaultAutoRoleSettings, onJoin: ["r1"], delayMinutes: 10 },
      }),
    );
    expect(d.assign).toBe(true);
    expect(d.deferReason).toBeNull();
  });

  it("reports partial remaining delay when partially elapsed", () => {
    const joinedAt = new Date("2026-01-01T00:00:00Z");
    const now = new Date("2026-01-01T00:04:00Z"); // 4 of 10 min elapsed
    const d = decideAutoRoles(
      baseInput({
        now,
        joinedAt,
        settings: { ...defaultAutoRoleSettings, onJoin: ["r1"], delayMinutes: 10 },
      }),
    );
    expect(d.assign).toBe(false);
    expect(d.deferReason).toBe("delay");
    expect(d.delayMs).toBe(6 * 60_000);
  });
});

describe("parseRoleIds", () => {
  it("returns an empty list for non-arrays", () => {
    expect(parseRoleIds(undefined)).toEqual([]);
    expect(parseRoleIds(null)).toEqual([]);
    expect(parseRoleIds("r1")).toEqual([]);
    expect(parseRoleIds(42)).toEqual([]);
  });

  it("keeps unique non-empty strings in order", () => {
    expect(parseRoleIds(["a", "b", "a", "", "c"])).toEqual(["a", "b", "c"]);
  });

  it("drops non-string entries", () => {
    expect(parseRoleIds(["a", 1, null, "b", {}])).toEqual(["a", "b"]);
  });
});

describe("parseDelayMinutes", () => {
  it("returns 0 for invalid inputs", () => {
    expect(parseDelayMinutes(undefined)).toBe(0);
    expect(parseDelayMinutes(null)).toBe(0);
    expect(parseDelayMinutes("abc")).toBe(0);
    expect(parseDelayMinutes(Number.NaN)).toBe(0);
  });

  it("accepts numbers and floors them", () => {
    expect(parseDelayMinutes(10)).toBe(10);
    expect(parseDelayMinutes(10.9)).toBe(10);
  });

  it("clamps negatives to 0", () => {
    expect(parseDelayMinutes(-5)).toBe(0);
  });

  it("accepts numeric strings", () => {
    expect(parseDelayMinutes("15")).toBe(15);
    expect(parseDelayMinutes("15abc")).toBe(15);
  });
});