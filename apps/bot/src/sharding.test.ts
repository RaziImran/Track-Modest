import { describe, it, expect } from "vitest";
import { resolveShardCount } from "./sharding.js";

describe("sharding", () => {
  it("returns explicit positive integer from raw value", () => {
    expect(resolveShardCount("4")).toBe(4);
  });

  it("falls back to auto for missing/invalid", () => {
    expect(resolveShardCount(undefined)).toBe("auto");
    expect(resolveShardCount("")).toBe("auto");
    expect(resolveShardCount("0")).toBe("auto");
    expect(resolveShardCount("-2")).toBe("auto");
    expect(resolveShardCount("abc")).toBe("auto");
    expect(resolveShardCount("1.5")).toBe("auto");
  });

  it("ignores whitespace-only", () => {
    expect(resolveShardCount("   ")).toBe("auto");
  });
});
