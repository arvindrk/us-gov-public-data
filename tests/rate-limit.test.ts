/**
 * Per-caller request limits (src/server/rate-limit.ts).
 */

import { describe, it, expect, vi } from "vitest";
import { ToolCallError } from "../src/server/errors.js";
import { CallerRateLimiter, DEFAULT_RATE_LIMITS, HTTP_REQUEST_LIMITS, limitToolCalls, rateLimitsFromEnv } from "../src/server/rate-limit.js";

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

describe("HTTP_REQUEST_LIMITS", () => {
  it("has no daily cap, so protocol traffic alone never locks a caller out for the day", () => {
    const c = clock();
    const limiter = new CallerRateLimiter(HTTP_REQUEST_LIMITS, c.now);
    for (let minute = 0; minute < 10; minute++) {
      for (let i = 0; i < HTTP_REQUEST_LIMITS.perMinute; i++) expect(limiter.check("a").allowed).toBe(true);
      c.advance(60_000);
    }
  });
});

describe("limitToolCalls", () => {
  const caller = (ip: string) => ({ session: { caller: { ip } } });
  const echo = { name: "echo", execute: async (args: unknown, _context: unknown) => args };

  it("runs the tool while the caller is under the limit", async () => {
    const tool = limitToolCalls(echo, new CallerRateLimiter({ perMinute: 1, perDay: 10 }));
    await expect(tool.execute({ x: 1 }, caller("203.0.113.9"))).resolves.toEqual({ x: 1 });
  });

  it("refuses a call over the limit with a rate_limited ToolCallError and the hint", async () => {
    const execute = vi.fn(async (_args: unknown, _context: unknown) => "ran");
    const tool = limitToolCalls({ name: "echo", execute }, new CallerRateLimiter({ perMinute: 1, perDay: 10 }), " Or wait.");
    await tool.execute({}, caller("203.0.113.9"));
    const error = await tool.execute({}, caller("203.0.113.9")).catch(e => e);
    expect(error).toBeInstanceOf(ToolCallError);
    expect(error.kind).toBe("rate_limited");
    expect(error.message).toMatch(/^echo: too many calls \(per-minute limit\)\. Try again in \d+s\. Or wait\.$/);
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it("counts each caller separately, and callers without an IP together", async () => {
    const tool = limitToolCalls(echo, new CallerRateLimiter({ perMinute: 1, perDay: 10 }));
    await tool.execute({}, caller("203.0.113.9"));
    await expect(tool.execute({}, caller("198.51.100.1"))).resolves.toEqual({});
    await tool.execute({}, {});
    await expect(tool.execute({}, {})).rejects.toBeInstanceOf(ToolCallError);
  });

  it("keeps the tool's other fields", () => {
    const tool = limitToolCalls({ ...echo, description: "d" }, new CallerRateLimiter(DEFAULT_RATE_LIMITS));
    expect(tool).toMatchObject({ name: "echo", description: "d" });
  });
});
