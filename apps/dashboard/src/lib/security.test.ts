import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

const mockInc = vi.fn();
const mockPexpire = vi.fn();
const mockPttl = vi.fn();

vi.mock("@modest/shared", () => ({
  loadEnv: vi.fn(() => ({})),
  getEnv: vi.fn(() => ({ REDIS_URL: "redis://localhost:6379" })),
  createRedis: vi.fn(() => ({
    incr: mockInc,
    pexpire: mockPexpire,
    pttl: mockPttl,
  })),
}));

const security = await import("./security.js");
const { rateLimit, blockPrivateIp, cspHeaders } = security;

beforeEach(() => {
  mockInc.mockReset();
  mockPexpire.mockReset();
  mockPttl.mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("rateLimit", () => {
  it("allows requests within the window and tracks remaining", async () => {
    mockInc.mockResolvedValue(1);
    mockPexpire.mockResolvedValue(1);
    mockPttl.mockResolvedValue(60000);

    const result = await rateLimit("user-1", 3, 60000);

    expect(result.allowed).toBe(true);
    expect(result.remaining).toBe(2);
    expect(result.reset).toBe(60000);
    expect(mockInc).toHaveBeenCalledWith("rl:user-1");
    expect(mockPexpire).toHaveBeenCalledWith("rl:user-1", 60000);
  });

  it("sets expiry only on the first hit of a window", async () => {
    mockInc.mockResolvedValue(2);
    mockPttl.mockResolvedValue(30000);

    await rateLimit("user-1", 3, 60000);

    expect(mockPexpire).not.toHaveBeenCalled();
  });

  it("rejects requests over the limit", async () => {
    mockInc.mockResolvedValue(4);
    mockPttl.mockResolvedValue(5000);

    const result = await rateLimit("user-1", 3, 60000);

    expect(result.allowed).toBe(false);
    expect(result.remaining).toBe(0);
  });

  it("never reports negative remaining", async ()  => {
    mockInc.mockResolvedValue(100);
    mockPttl.mockResolvedValue(1000);

    const result = await rateLimit("user-1", 3, 60000);

    expect(result.remaining).toBe(0);
  });
});

describe("blockPrivateIp", () => {
  it("returns true for private, loopback and link-local addresses", () => {
    expect(blockPrivateIp("10.0.0.1")).toBe(true);
    expect(blockPrivateIp("172.16.0.1")).toBe(true);
    expect(blockPrivateIp("172.31.255.255")).toBe(true);
    expect(blockPrivateIp("192.168.1.1")).toBe(true);
    expect(blockPrivateIp("127.0.0.1")).toBe(true);
    expect(blockPrivateIp("::1")).toBe(true);
    expect(blockPrivateIp("fe80::1")).toBe(true);
  });

  it("returns false for public addresses", () => {
    expect(blockPrivateIp("1.2.3.4")).toBe(false);
    expect(blockPrivateIp("172.15.0.1")).toBe(false);
    expect(blockPrivateIp("172.32.0.1")).toBe(false);
    expect(blockPrivateIp("192.169.0.1")).toBe(false);
    expect(blockPrivateIp("8.8.8.8")).toBe(false);
  });
});

describe("cspHeaders", () => {
  it("returns a Content-Security-Policy header object", () => {
    const headers = cspHeaders();
    expect(headers["Content-Security-Policy"]).toBeDefined();
    expect(String(headers["Content-Security-Policy"])).toContain(
      "default-src 'self'",
    );
    expect(String(headers["Content-Security-Policy"])).toContain(
      "frame-ancestors 'none'",
    );
  });
});
