/**
 * HTTP client core: URL building, auth placement, errors, retries and caching.
 * (Retry-After and deadlines: client-deadlines.test.ts. Credential-free cache
 * keys: cache-secrets.test.ts. Empty bodies: dol-response-envelope.test.ts.)
 */

import { getGlobalDispatcher, MockAgent, setGlobalDispatcher } from "undici";
import { describe, it, expect, vi, afterEach } from "vitest";
import { MAX_REJECTIONS, REJECTION_TTL_MS, createClient, qp, type ClientConfig } from "../src/shared/client.js";
import { MissingCredentialsError } from "../src/shared/errors.js";
import { sdkLog, setSdkLogger } from "../src/shared/log.js";
import { trackSources } from "../src/shared/request-context.js";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

type Reply = { status?: number; body?: unknown; headers?: Record<string, string> } | Error;

/** Stub fetch with a queue of replies (the last one repeats); records every call. */
function stubFetch(...replies: Reply[]) {
  const calls: { url: string; init?: RequestInit }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    const reply = replies[Math.min(calls.length - 1, replies.length - 1)] ?? {};
    if (reply instanceof Error) throw reply;
    const body = typeof reply.body === "string" ? reply.body : JSON.stringify(reply.body ?? {});
    return new Response(body, { status: reply.status ?? 200, headers: reply.headers });
  }));
  return calls;
}

/** Move the clock forward by `ms`; `later(0)` freezes it, so steps are measured from one instant. */
function later(ms: number) {
  const now = Date.now() + ms;
  vi.spyOn(Date, "now").mockReturnValue(now);
}

let n = 0;
/** A client with a unique cache namespace, so tests never share cache entries. */
const client = (config: Partial<ClientConfig> = {}) =>
  createClient({ baseUrl: "https://api.test/v1", name: `core-${++n}`, rateLimit: { perSecond: 1000, burst: 1000 }, ...config });

describe("qp", () => {
  it("drops empty values, stringifies booleans and keeps zero and arrays", () => {
    expect(qp({ a: undefined, b: null, c: "", d: 0, e: false, f: true, g: ["x", "y"], h: "v" }))
      .toEqual({ d: 0, e: "false", f: "true", g: ["x", "y"], h: "v" });
  });
});

describe("URL building", () => {
  it("joins the path, encodes values, repeats array keys and keeps bracketed keys", async () => {
    const calls = stubFetch({ body: {} });
    await client().get("series", {
      q: "a b&c=d/é", n: 5, skip: undefined, blank: "", "facets[series][]": ["A 1", "B"], "page[size]": 10,
    });
    expect(calls[0].url).toBe(
      "https://api.test/v1/series?q=a%20b%26c%3Dd%2F%C3%A9&n=5&facets[series][]=A%201&facets[series][]=B&page[size]=10",
    );
  });

  it("adds no query string when there are no params", async () => {
    const calls = stubFetch({ body: {} });
    await client().get("/plain", { gone: undefined });
    expect(calls[0].url).toBe("https://api.test/v1/plain");
  });
});

describe("connections", () => {
  it("sends upstream requests through the host's global dispatcher (proxy, mock, custom CA)", async () => {
    const original = getGlobalDispatcher();
    const mock = new MockAgent();
    mock.disableNetConnect();
    mock.get("http://upstream.invalid").intercept({ path: "/x" }).reply(200, { from: "mock" });
    setGlobalDispatcher(mock);
    try {
      await expect(client({ baseUrl: "http://upstream.invalid", maxRetries: 0 }).get("/x")).resolves.toEqual({ from: "mock" });
    } finally {
      setGlobalDispatcher(original);
    }
  });
});

describe("auth", () => {
  it("query auth: puts the key first, keeps extra params, and omits a missing key", async () => {
    vi.stubEnv("CORE_TEST_KEY", "s3cret/+");
    const calls = stubFetch({ body: {} });
    const auth = { type: "query" as const, envParams: { api_key: "CORE_TEST_KEY" }, extraParams: { file_type: "json" } };
    await client({ auth }).get("/obs", { id: "GDP" });
    expect(calls[0].url).toBe("https://api.test/v1/obs?api_key=s3cret%2F%2B&file_type=json&id=GDP");

    vi.stubEnv("CORE_TEST_KEY", "");
    await client({ auth }).get("/obs", { id: "GDP" });
    expect(calls[1].url).toBe("https://api.test/v1/obs?file_type=json&id=GDP");
  });

  it("header auth: applies the prefix and merges default headers", async () => {
    vi.stubEnv("CORE_TEST_TOKEN", "tok");
    const calls = stubFetch({ body: {} });
    await client({
      auth: { type: "header", envParams: { Authorization: "CORE_TEST_TOKEN" }, prefix: "Bearer " },
      defaultHeaders: { "User-Agent": "test-agent" },
    }).get("/x");
    expect(calls[0].init?.headers).toEqual({ "User-Agent": "test-agent", Authorization: "Bearer tok" });
    expect(calls[0].url).toBe("https://api.test/v1/x");
  });

  it("body auth: sends the key and extra params in the POST body only when a key is set", async () => {
    const auth = { type: "body" as const, envParams: { registrationkey: "CORE_TEST_BODY_KEY" }, extraParams: { catalog: "true" } };
    const calls = stubFetch({ body: {} });
    vi.stubEnv("CORE_TEST_BODY_KEY", "k1");
    await client({ auth }).post("/data", { seriesid: ["A"] });
    expect(JSON.parse(calls[0].init?.body as string)).toEqual({ seriesid: ["A"], catalog: "true", registrationkey: "k1" });
    expect(calls[0].init?.method).toBe("POST");
    expect((calls[0].init!.headers as Record<string, string>)["Content-Type"]).toBe("application/json");

    vi.stubEnv("CORE_TEST_BODY_KEY", "");
    await client({ auth }).post("/data", { seriesid: ["A"] });
    expect(JSON.parse(calls[1].init?.body as string)).toEqual({ seriesid: ["A"] });
  });

  it("names the missing environment variables on 401/403 without credentials", async () => {
    vi.stubEnv("CORE_TEST_MISSING", "");
    stubFetch({ status: 403, body: "forbidden" });
    const auth = { type: "query" as const, envParams: { key: "CORE_TEST_MISSING" } };
    await expect(client({ auth }).get("/x")).rejects.toThrow(
      /API key required \(HTTP 403\)\. Set the CORE_TEST_MISSING environment variable/,
    );
  });

  it("reports the upstream error on 401 when credentials are set", async () => {
    vi.stubEnv("CORE_TEST_BAD", "wrong");
    stubFetch({ status: 401, body: "invalid api key" });
    const auth = { type: "query" as const, envParams: { key: "CORE_TEST_BAD" } };
    await expect(client({ auth, name: "badkey" }).get("/x")).rejects.toThrow("badkey: HTTP 401 — invalid api key");
  });
});

describe("errors and retries", () => {
  it("does not retry client errors, and truncates long error bodies", async () => {
    const calls = stubFetch({ status: 404, body: "x".repeat(500) });
    await expect(client({ name: "nf" }).get("/missing")).rejects.toThrow(
      `nf: HTTP 404 — ${"x".repeat(300)}… (truncated, 500 chars total)`,
    );
    expect(calls).toHaveLength(1);
  });

  it("does not retry a 500", async () => {
    const calls = stubFetch({ status: 500, body: "boom" });
    await expect(client().get("/x")).rejects.toThrow(/HTTP 500 — boom/);
    expect(calls).toHaveLength(1);
  });

  it("retries a 502 and a network error, then succeeds", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(Math, "random").mockReturnValue(0); // shortest backoff: 500ms, then 1s
    const calls = stubFetch({ status: 502, body: "bad gateway" }, new TypeError("fetch failed"), { body: { ok: true } });
    await expect(client().get("/flaky")).resolves.toEqual({ ok: true });
    expect(calls).toHaveLength(3);
  });

  it("reports each retry to the SDK logger with the API name, never the URL", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const previous = sdkLog();
    const warn = vi.fn();
    setSdkLogger({ warn, info: vi.fn() });
    try {
      vi.stubEnv("CORE_TEST_RETRY_KEY", "retry-secret-123");
      stubFetch({ status: 502, body: "bad gateway" }, { body: { ok: true } });
      const auth = { type: "query" as const, envParams: { key: "CORE_TEST_RETRY_KEY" } };
      await client({ auth, name: "retrying" }).get("/flaky");
    } finally {
      setSdkLogger(previous);
    }
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      { api: "retrying", status: 502, delayMs: 500, attempt: 1, maxRetries: 2 },
      "retrying: HTTP 502, retry in 500ms (1/2)",
    );
    expect(JSON.stringify(warn.mock.calls)).not.toContain("retry-secret-123");
  });

  it("surfaces the last retryable response once retries run out", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(Math, "random").mockReturnValue(0);
    const calls = stubFetch({ status: 503, body: "down" });
    await expect(client({ maxRetries: 1 }).get("/down")).rejects.toThrow(/HTTP 503 — down/);
    expect(calls).toHaveLength(2);
  });

  it("explains invalid JSON", async () => {
    stubFetch({ body: "<html>maintenance</html>" });
    await expect(client({ name: "html" }).get("/x")).rejects.toThrow(/html: invalid JSON in response \(HTTP 200\)/);
  });

  it("throws checkError's message, remembers it for a while, and never caches the error body as data", async () => {
    later(0);
    const calls = stubFetch({ body: { error: "bad series" } }, { body: { data: [1] } });
    const api = client({ name: "chk", checkError: d => (d as { error?: string }).error ?? null });
    await expect(api.get("/s")).rejects.toThrow("chk: bad series");
    await expect(api.get("/s")).rejects.toThrow("chk: bad series");
    expect(calls).toHaveLength(1);
    later(REJECTION_TTL_MS);
    await expect(api.get("/s")).resolves.toEqual({ data: [1] });
    expect(calls).toHaveLength(2);
  });

  it("throws typed errors: UpstreamError with the deciding status, or MissingCredentialsError", async () => {
    vi.stubEnv("CORE_TEST_NONE", "");
    stubFetch({ status: 404, body: "no" });
    expect(await client().get("/a").catch(e => e)).toMatchObject({ name: "UpstreamError", status: 404, transient: false });
    stubFetch(new TypeError("fetch failed"));
    expect(await client({ maxRetries: 0 }).get("/a").catch(e => e)).toMatchObject({ name: "UpstreamError", status: undefined, transient: true });
    stubFetch({ status: 401, body: "no key" });
    const auth = { type: "query" as const, envParams: { key: "CORE_TEST_NONE" } };
    expect(await client({ auth }).get("/a").catch(e => e)).toBeInstanceOf(MissingCredentialsError);
  });
});

describe("caching", () => {
  it("serves repeat GETs from the cache, keyed by the full URL", async () => {
    const calls = stubFetch({ body: { v: 1 } });
    const api = client();
    await api.get("/a", { x: 1 });
    await api.get("/a", { x: 1 });
    await api.get("/a", { x: 2 });
    expect(calls.map(c => c.url)).toEqual(["https://api.test/v1/a?x=1", "https://api.test/v1/a?x=2"]);
  });

  it("remembers a deterministic rejection for REJECTION_TTL_MS instead of resending it", async () => {
    later(0);
    const calls = stubFetch({ status: 404, body: "no" }, { body: { v: 1 } });
    const api = client();
    const first = await trackSources(() => api.get<never>("/a").catch((e: Error) => e));
    const second = await trackSources(() => api.get<never>("/a").catch((e: Error) => e));
    expect(second.result).toMatchObject({ name: "UpstreamError", status: 404, message: first.result.message });
    expect(calls).toHaveLength(1);
    expect(first.sources).toEqual([expect.objectContaining({ cached: false, status: 404, attempts: 1, error: expect.stringContaining("HTTP 404") })]);
    expect(second.sources).toEqual([{ ...first.sources[0], cached: true }]);

    later(REJECTION_TTL_MS - 1);
    await expect(api.get("/a")).rejects.toThrow(/404/);
    expect(calls).toHaveLength(1);
    later(1);
    await expect(api.get("/a")).resolves.toEqual({ v: 1 });
    expect(calls).toHaveLength(2);
  });

  it.each([
    ["a server error", { status: 500, body: "boom" }],
    ["rate limiting", { status: 429, body: "slow down" }],
    ["an auth failure", { status: 403, body: "bad key" }],
    ["a timeout", Object.assign(new Error("timed out"), { name: "TimeoutError" })],
  ])("never remembers %s", async (_label, reply) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const calls = stubFetch(reply as Reply, { body: { v: 1 } });
    const api = client({ maxRetries: 0 });
    await expect(api.get("/a")).rejects.toThrow();
    await expect(api.get("/a")).resolves.toEqual({ v: 1 });
    expect(calls).toHaveLength(2);
  });

  it("remembers rejections only while caching is on, and at most MAX_REJECTIONS of them", async () => {
    const uncached = stubFetch({ status: 400, body: "bad" });
    const off = client({ cacheTtlMs: 0 });
    await expect(off.get("/a")).rejects.toThrow();
    await expect(off.get("/a")).rejects.toThrow();
    expect(uncached).toHaveLength(2);

    const calls = stubFetch({ status: 400, body: "bad" });
    const api = client();
    for (let i = 0; i <= MAX_REJECTIONS; i++) await api.get(`/r${i}`).catch(() => {});
    await api.get(`/r${MAX_REJECTIONS}`).catch(() => {}); // newest: remembered
    await api.get("/r0").catch(() => {}); // oldest: forgotten
    expect(calls).toHaveLength(MAX_REJECTIONS + 2);
  });

  it("records failed requests as sources, with credentials removed and retries counted", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(Math, "random").mockReturnValue(0);
    vi.stubEnv("CORE_TEST_ECHO", "secret-key-123");
    stubFetch({ status: 503, body: "down" }, { status: 400, body: "bad request for key=secret-key-123" });
    const auth = { type: "query" as const, envParams: { key: "CORE_TEST_ECHO" } };
    const { result, sources } = await trackSources(() => client({ auth, name: "echo" }).get<never>("/x").catch((e: Error) => e));
    expect(result.message).toBe("echo: HTTP 400 — bad request for key=[redacted]");
    expect(sources).toEqual([{
      url: "https://api.test/v1/x", method: "GET", fetchedAt: expect.any(Number), cached: false,
      status: 400, attempts: 2, durationMs: expect.any(Number), error: "echo: HTTP 400 — bad request for key=[redacted]",
    }]);
  });

  it("keys POSTs by body, keeps text and JSON apart, and clears on request", async () => {
    const calls = stubFetch({ body: { v: 1 } });
    const api = client();
    await api.post("/q", { a: 1 });
    await api.post("/q", { a: 1 });
    await api.post("/q", { a: 2 });
    expect(calls).toHaveLength(2);

    await api.get("/t");
    expect(await api.getText("/t")).toBe('{"v":1}');
    expect(calls).toHaveLength(4);

    api.clearCache();
    await api.get("/t");
    expect(calls).toHaveLength(5);
  });

  it("never caches with cacheTtlMs: 0", async () => {
    const calls = stubFetch({ body: { v: 1 } });
    const api = client({ cacheTtlMs: 0 });
    await api.get("/a");
    await api.get("/a");
    expect(calls).toHaveLength(2);
  });
});
