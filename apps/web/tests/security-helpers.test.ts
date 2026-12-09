import { beforeEach, describe, expect, it } from "vitest";
import { assertSameOrigin, readJson } from "@/lib/http";
import { rateLimit, resetRateLimits } from "@/lib/rate-limit";
import { redactMetadata } from "@/lib/redact";
import { addMemberSchema, loginSchema, paginationSchema } from "@/lib/validation/schemas";

describe("audit redaction", () => {
  it("hides secrets, keeps normal fields", () => {
    const out = redactMetadata({
      email: "a@b.co", password: "hunter2", nested: { apiKey: "k", authToken: "t", resourceKey: "bucket-1" },
      list: [{ passwordHash: "x", role: "VIEWER" }],
    });
    expect(out).toEqual({
      email: "a@b.co", password: "[REDACTED]",
      nested: { apiKey: "[REDACTED]", authToken: "[REDACTED]", resourceKey: "bucket-1" },
      list: [{ passwordHash: "[REDACTED]", role: "VIEWER" }],
    });
  });
});

describe("rate limiter", () => {
  beforeEach(() => resetRateLimits());
  it("blocks after the limit and recovers after the window", () => {
    expect(rateLimit("k", 2, 1000, 0)).toBe(true);
    expect(rateLimit("k", 2, 1000, 10)).toBe(true);
    expect(rateLimit("k", 2, 1000, 20)).toBe(false);
    expect(rateLimit("k", 2, 1000, 1500)).toBe(true);
  });
  it("tracks keys separately", () => {
    expect(rateLimit("a", 1, 1000, 0)).toBe(true);
    expect(rateLimit("b", 1, 1000, 0)).toBe(true);
  });
});

describe("validation", () => {
  it("pagination is bounded", () => {
    expect(paginationSchema.parse({})).toEqual({ page: 1, pageSize: 10 });
    expect(paginationSchema.parse({ page: "2", pageSize: "50" })).toEqual({ page: 2, pageSize: 50 });
    expect(() => paginationSchema.parse({ pageSize: "1000" })).toThrow();
    expect(() => paginationSchema.parse({ page: "0" })).toThrow();
  });
  it("emails are normalized and passwords need length", () => {
    expect(loginSchema.parse({ email: "  Ana@Example.COM ", password: "x" }).email).toBe("ana@example.com");
    expect(() => addMemberSchema.parse({ name: "A", email: "a@b.co", password: "short", role: "VIEWER" })).toThrow();
    expect(() => addMemberSchema.parse({ name: "A", email: "a@b.co", password: "long-enough-pw", role: "GOD" })).toThrow();
  });
});

describe("http helpers", () => {
  const req = (headers: Record<string, string>) => new Request("http://localhost:3417/api/x", { method: "POST", headers });
  it("same-origin passes, cross-origin is blocked", () => {
    expect(() => assertSameOrigin(req({ origin: "http://localhost:3417", host: "localhost:3417" }))).not.toThrow();
    expect(() => assertSameOrigin(req({ origin: "https://evil.example", host: "localhost:3417" }))).toThrowError(/Cross-origin/);
    expect(() => assertSameOrigin(req({ host: "localhost:3417" }))).not.toThrow();
  });
  it("rejects oversized and invalid JSON bodies", async () => {
    const big = new Request("http://x/", { method: "POST", body: JSON.stringify({ a: "x".repeat(20_000) }) });
    await expect(readJson(big)).rejects.toMatchObject({ status: 413 });
    const bad = new Request("http://x/", { method: "POST", body: "{nope" });
    await expect(readJson(bad)).rejects.toMatchObject({ status: 422 });
  });
});
