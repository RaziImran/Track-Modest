import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import dns from "node:dns";
import { validateUrl, isPrivateIp } from "./ssrf.js";

/* global URL */

describe("isPrivateIp", () => {
  it("returns true for loopback, link-local and private IPv4 ranges", () => {
    expect(isPrivateIp("127.0.0.1")).toBe(true);
    expect(isPrivateIp("127.255.255.255")).toBe(true);
    expect(isPrivateIp("10.0.0.1")).toBe(true);
    expect(isPrivateIp("10.255.255.255")).toBe(true);
    expect(isPrivateIp("172.16.0.1")).toBe(true);
    expect(isPrivateIp("172.31.255.255")).toBe(true);
    expect(isPrivateIp("192.168.0.1")).toBe(true);
    expect(isPrivateIp("192.168.255.255")).toBe(true);
    expect(isPrivateIp("::1")).toBe(true);
    expect(isPrivateIp("fe80::1")).toBe(true);
    expect(isPrivateIp("fe80:1234::abcd")).toBe(true);
  });

  it("returns false for public IPs and boundary-adjacent private ranges", () => {
    expect(isPrivateIp("1.2.3.4")).toBe(false);
    expect(isPrivateIp("8.8.8.8")).toBe(false);
    expect(isPrivateIp("172.15.255.255")).toBe(false);
    expect(isPrivateIp("172.32.0.1")).toBe(false);
    expect(isPrivateIp("192.167.255.255")).toBe(false);
    expect(isPrivateIp("192.169.0.1")).toBe(false);
    expect(isPrivateIp("2001:db8::1")).toBe(false);
  });
});

describe("validateUrl", () => {
  let lookupSpy: any;

  beforeEach(() => {
    lookupSpy = vi.spyOn(dns.promises, "lookup");
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("resolves and returns a URL for a public https address", async () => {
    lookupSpy.mockResolvedValue([{ address: "1.2.3.4", family: 4 }]);
    const url = await validateUrl("https://example.com/resource");
    expect(url.protocol).toBe("https:");
    expect(url.hostname).toBe("example.com");
  });

  it("resolves and returns a URL for a public http address", async () => {
    lookupSpy.mockResolvedValue({ address: "93.184.216.34", family: 4 });
    const url = await validateUrl("http://example.com/");
    expect(url.protocol).toBe("http:");
  });

  it("rejects non http/https schemes", async () => {
    await expect(validateUrl("ftp://example.com/file")).rejects.toThrow(
      /Unsupported protocol/,
    );
    await expect(validateUrl("ws://example.com/socket")).rejects.toThrow(
      /Unsupported protocol/,
    );
  });

  it("rejects URLs that cannot be parsed", async () => {
    await expect(validateUrl("not-a-url")).rejects.toThrow();
  });

  it("blocks the 10.x private range", async () => {
    lookupSpy.mockResolvedValue([{ address: "10.0.0.1", family: 4 }]);
    await expect(validateUrl("http://10.0.0.1/")).rejects.toThrow(
      /Private IP address blocked/,
    );
  });

  it("blocks the 127.x loopback range", async () => {
    lookupSpy.mockResolvedValue([{ address: "127.0.0.1", family: 4 }]);
    await expect(validateUrl("http://127.0.0.1/")).rejects.toThrow(
      /Private IP address blocked/,
    );
  });

  it("blocks the 172.16-31.x private range", async () => {
    lookupSpy.mockResolvedValue([{ address: "172.16.0.1", family: 4 }]);
    await expect(validateUrl("http://172.16.0.1/")).rejects.toThrow(
      /Private IP address blocked/,
    );
    lookupSpy.mockResolvedValue([{ address: "172.31.255.255", family: 4 }]);
    await expect(validateUrl("http://172.31.255.255/")).rejects.toThrow(
      /Private IP address blocked/,
    );
  });

  it("allows 172.15.x and 172.32.x (outside the private range)", async () => {
    lookupSpy.mockResolvedValue([{ address: "172.15.0.1", family: 4 }]);
    await expect(validateUrl("http://172.15.0.1/")).resolves.toBeInstanceOf(
      URL,
    );
    lookupSpy.mockResolvedValue([{ address: "172.32.0.1", family: 4 }]);
    await expect(validateUrl("http://172.32.0.1/")).resolves.toBeInstanceOf(
      URL,
    );
  });

  it("blocks the 192.168.x private range", async () => {
    lookupSpy.mockResolvedValue([{ address: "192.168.1.1", family: 4 }]);
    await expect(validateUrl("http://192.168.1.1/")).rejects.toThrow(
      /Private IP address blocked/,
    );
  });

  it("blocks IPv6 loopback ::1", async () => {
    lookupSpy.mockResolvedValue([{ address: "::1", family: 6 }]);
    await expect(validateUrl("http://[::1]/")).rejects.toThrow(
      /Private IP address blocked/,
    );
  });

  it("blocks IPv6 link-local fe80::/10", async () => {
    lookupSpy.mockResolvedValue([{ address: "fe80::1", family: 6 }]);
    await expect(validateUrl("http://[fe80::1]/")).rejects.toThrow(
      /Private IP address blocked/,
    );
  });

  it("blocks when any resolved address is private", async () => {
    lookupSpy.mockResolvedValue([
      { address: "1.2.3.4", family: 4 },
      { address: "10.0.0.1", family: 4 },
    ]);
    await expect(validateUrl("http://example.com/")).rejects.toThrow(
      /Private IP address blocked/,
    );
  });
});
