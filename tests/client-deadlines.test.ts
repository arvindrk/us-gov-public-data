/**
 * HTTP client time budget: capped Retry-After, per-attempt timeouts that cover
 * the response body, and an overall deadline across retries.
 */

import { describe, it, expect, vi, afterEach } from "vitest";
import { createClient, MAX_RETRY_AFTER_MS, RateLimitedError } from "../src/shared/client.js";

afterEach(() => vi.unstubAllGlobals());

/** fetch mock that never produces headers until its signal aborts. */
function hangingFetch() {
  return vi.fn((_url: string, init?: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(init.signal!.reason));
    }),
  );
}

describe("Retry-After handling", () => {
  it("fails fast instead of sleeping on an excessive Retry-After", async () => {
    const fetchFn = vi.fn(async () => new Response("slow down", { status: 429, headers: { "Retry-After": "3600" } }));
    vi.stubGlobal("fetch", fetchFn);
    const api = createClient({ baseUrl: "https://x.test", name: "ratelimited", cacheTtlMs: 0 });

    const started = Date.now();
    await expect(api.get("/a")).rejects.toThrow(/retry after 3600s/);
    expect(Date.now() - started).toBeLessThan(1000);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(MAX_RETRY_AFTER_MS).toBeLessThan(3600 * 1000);
  });

  it("honors a short Retry-After and then succeeds", async () => {
    const fetchFn = vi.fn()
      .mockResolvedValueOnce(new Response("busy", { status: 503, headers: { "Retry-After": "1" } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: 1 }), { status: 200 }));
    vi.stubGlobal("fetch", fetchFn);
    const api = createClient({ baseUrl: "https://x.test", name: "retry-short", cacheTtlMs: 0 });

    const started = Date.now();
    await expect(api.get("/a")).resolves.toEqual({ ok: 1 });
    expect(Date.now() - started).toBeGreaterThanOrEqual(900);
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });
});

describe("timeouts", () => {
  it("times out a response whose body stalls after headers", async () => {
    const fetchFn = vi.fn(async (_url: string, init?: RequestInit) => {
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('{"partial":'));
          init?.signal?.addEventListener("abort", () => controller.error(init.signal!.reason));
        },
      });
      return new Response(stream, { status: 200 });
    });
    vi.stubGlobal("fetch", fetchFn);
    const api = createClient({ baseUrl: "https://x.test", name: "stall", cacheTtlMs: 0, timeoutMs: 300, maxRetries: 0 });

    const started = Date.now();
    await expect(api.get("/a")).rejects.toThrow("stall: timed out while reading the response body");
    expect(Date.now() - started).toBeLessThan(3000);
  });

  it("reports a clear error when headers never arrive", async () => {
    vi.stubGlobal("fetch", hangingFetch());
    const api = createClient({ baseUrl: "https://x.test", name: "hang", cacheTtlMs: 0, timeoutMs: 200, maxRetries: 0 });
    await expect(api.get("/a")).rejects.toThrow("hang: request timed out");
  });

  it("stops retrying at the overall deadline", async () => {
    const fetchFn = hangingFetch();
    vi.stubGlobal("fetch", fetchFn);
    const api = createClient({
      baseUrl: "https://x.test",
      name: "deadline",
      cacheTtlMs: 0,
      timeoutMs: 300,
      deadlineMs: 800,
      maxRetries: 10,
    });

    const started = Date.now();
    await expect(api.get("/a")).rejects.toThrow(/deadline: request timed out/);
    const elapsed = Date.now() - started;
    expect(elapsed).toBeLessThan(2500);
    expect(fetchFn.mock.calls.length).toBeLessThan(4);
  });
});

describe("rate-limit wait", () => {
  it("turns away at once, sending nothing, the callers the rate limit can't serve before the deadline", async () => {
    const fetchFn = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchFn);
    const api = createClient({
      baseUrl: "https://x.test", name: "slow-bucket", cacheTtlMs: 0, deadlineMs: 2000,
      rateLimit: { perSecond: 2, burst: 1 },
    });
    const outcomes = await Promise.all(Array.from({ length: 8 }, async (_, i) => {
      const started = Date.now();
      const error = await api.get(`/q${i}`).then(() => null, (e: unknown) => e);
      return { error, elapsed: Date.now() - started };
    }));

    // 2000ms deadline less 1000ms for the attempt: the immediate token plus waits of 500ms and 1000ms.
    const served = outcomes.filter(o => o.error === null);
    expect(served).toHaveLength(3);
    expect(fetchFn).toHaveBeenCalledTimes(3);
    for (const { error, elapsed } of outcomes.filter(o => o.error !== null)) {
      expect(error).toBeInstanceOf(RateLimitedError);
      expect(elapsed).toBeLessThan(100);
    }
    expect(Math.max(...outcomes.map(o => o.elapsed))).toBeLessThan(1500);
  });

  it("does not queue a retry: with no token free, the call fails with the upstream error", async () => {
    const fetchFn = vi.fn(async () => new Response("busy", { status: 503, headers: { "Retry-After": "0" } }));
    vi.stubGlobal("fetch", fetchFn);
    // The next token is 2s away, well inside the 45s deadline.
    const api = createClient({ baseUrl: "https://x.test", name: "retry-starved", cacheTtlMs: 0, rateLimit: { perSecond: 0.5, burst: 1 } });

    const started = Date.now();
    await expect(api.get("/a")).rejects.toThrow("retry-starved: HTTP 503");
    expect(Date.now() - started).toBeLessThan(1000);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("retries when a token is free", async () => {
    const fetchFn = vi.fn()
      .mockResolvedValueOnce(new Response("busy", { status: 503, headers: { "Retry-After": "0" } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: 1 }), { status: 200 }));
    vi.stubGlobal("fetch", fetchFn);
    const api = createClient({ baseUrl: "https://x.test", name: "retry-free", cacheTtlMs: 0, rateLimit: { perSecond: 0.5, burst: 2 } });
    await expect(api.get("/a")).resolves.toEqual({ ok: 1 });
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });
});
