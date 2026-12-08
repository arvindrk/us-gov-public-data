/**
 * Per-caller request limits (src/server/rate-limit.ts).
 */

import { describe, it, expect } from "vitest";
import { CallerRateLimiter, DEFAULT_RATE_LIMITS, rateLimitsFromEnv } from "../src/server/rate-limit.js";

function clock(start = Date.parse("2026-12-08T12:00:00Z")) {
  let t = start;
  return { now: () => t, advance: (ms: number) => { t += ms; } };
}

describe("CallerRateLimiter", () => {
  it("allows a burst up to the per-minute limit, then asks to retry", () => {
    const c = clock();
    const limiter = new CallerRateLimiter({ perMinute: 3, perDay: 100 }, c.now);
    expect([1, 2, 3].map(() => limiter.check("a").allowed)).toEqual([true, true, true]);
    expect(limiter.check("a")).toEqual({ allowed: false, limit: "minute", retryAfterSeconds: 20 });
  });

  it("refills continuously", () => {
    const c = clock();
    const limiter = new CallerRateLimiter({ perMinute: 3, perDay: 100 }, c.now);
    for (let i = 0; i < 3; i++) limiter.check("a");
    c.advance(20_000);
    expect(limiter.check("a").allowed).toBe(true);
    expect(limiter.check("a").allowed).toBe(false);
  });

  it("limits each caller separately", () => {
    const limiter = new CallerRateLimiter({ perMinute: 1, perDay: 100 }, clock().now);
    expect(limiter.check("a").allowed).toBe(true);
    expect(limiter.check("a").allowed).toBe(false);
    expect(limiter.check("b").allowed).toBe(true);
  });

  it("caps requests per UTC day and resets at midnight", () => {
    const c = clock(Date.parse("2026-12-08T23:59:00Z"));
    const limiter = new CallerRateLimiter({ perMinute: 100, perDay: 2 }, c.now);
    limiter.check("a");
    limiter.check("a");
    expect(limiter.check("a")).toEqual({ allowed: false, limit: "day", retryAfterSeconds: 60 });
    c.advance(60_000);
    expect(limiter.check("a").allowed).toBe(true);
  });

  it("does not count rejected requests", () => {
    const c = clock();
    const limiter = new CallerRateLimiter({ perMinute: 1, perDay: 2 }, c.now);
    limiter.check("a");
    for (let i = 0; i < 5; i++) limiter.check("a");
    c.advance(60_000);
    expect(limiter.check("a").allowed).toBe(true);
  });

  it("forgets callers from earlier days once they are fully refilled", () => {
    const c = clock();
    const limiter = new CallerRateLimiter({ perMinute: 5, perDay: 100 }, c.now);
    limiter.check("a");
    c.advance(24 * 60 * 60 * 1000);
    limiter.check("b");
    expect(limiter.size).toBe(1);
  });
});

describe("rateLimitsFromEnv", () => {
  it("uses the defaults when unset or invalid", () => {
    expect(rateLimitsFromEnv({})).toEqual(DEFAULT_RATE_LIMITS);
    expect(rateLimitsFromEnv({ MCP_RATE_LIMIT_PER_MINUTE: "0", MCP_RATE_LIMIT_PER_DAY: "lots" })).toEqual(DEFAULT_RATE_LIMITS);
    expect(rateLimitsFromEnv({ MCP_RATE_LIMIT_PER_MINUTE: "1.5" })).toEqual(DEFAULT_RATE_LIMITS);
  });

  it("reads positive integers", () => {
    expect(rateLimitsFromEnv({ MCP_RATE_LIMIT_PER_MINUTE: " 30 ", MCP_RATE_LIMIT_PER_DAY: "500" })).toEqual({ perMinute: 30, perDay: 500 });
  });
});
