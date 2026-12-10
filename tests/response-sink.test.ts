/**
 * The client hands each fetched body to the response sink, when one is
 * registered, and records where it went on the request's source.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { createClient, type ClientConfig } from "../src/shared/client.js";
import { trackSources } from "../src/shared/request-context.js";
import { setResponseSink, type ResponseSink, type UpstreamResponse } from "../src/shared/response-sink.js";
import { attachSources } from "../src/server/sources.js";

afterEach(() => {
  setResponseSink(undefined);
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function stubFetch(body: string, init: ResponseInit = {}) {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(body, init)));
}

/** A sink that keeps what it is given, storing each response under `stored/<n>`. */
function recordingSink(accept = true): ResponseSink & { captured: UpstreamResponse[] } {
  const captured: UpstreamResponse[] = [];
  return {
    captured,
    capture: response => {
      captured.push(response);
      return accept ? `stored/${captured.length}` : undefined;
    },
    close: async () => {},
  };
}

let n = 0;
const client = (config: Partial<ClientConfig> = {}) =>
  createClient({ baseUrl: "https://api.test/v1", name: `sink-${++n}`, rateLimit: { perSecond: 1000, burst: 1000 }, maxRetries: 0, ...config });

describe("response sink", () => {
  it("records nothing about bodies when no sink is registered", async () => {
    stubFetch(JSON.stringify({ rows: [1] }));
    const { result, sources } = await trackSources(() => client().get("series"));
    expect(result).toEqual({ rows: [1] });
    expect(sources[0]).not.toHaveProperty("responseKey");
    expect(sources[0]).not.toHaveProperty("responseBytes");
  });

  it("captures a fetched body and records its key and UTF-8 size on the source", async () => {
    const sink = recordingSink();
    setResponseSink(sink);
    const body = JSON.stringify({ name: "café" });
    stubFetch(body, { headers: { "content-type": "application/json" } });

    const { result, sources } = await trackSources(() => client().get("series", { id: "GDP" }));

    expect(result).toEqual({ name: "café" });
    expect(sink.captured).toHaveLength(1);
    expect(sink.captured[0]).toMatchObject({ url: "https://api.test/v1/series?id=GDP", contentType: "application/json", bytes: Buffer.byteLength(body) });
    expect(sink.captured[0].body()).toBe(body);
    expect(sources[0]).toMatchObject({ responseKey: "stored/1", responseBytes: Buffer.byteLength(body), cached: false });
  });

  it("removes the client's credentials from the body it hands over", async () => {
    vi.stubEnv("SINK_TEST_KEY", "sk-live-1234567890");
    const sink = recordingSink();
    setResponseSink(sink);
    stubFetch(JSON.stringify({ request: { UserID: "sk-live-1234567890" }, data: [] }));

    await client({ auth: { type: "query", envParams: { key: "SINK_TEST_KEY" } } }).get("data");

    expect(sink.captured[0].url).not.toContain("sk-live");
    expect(sink.captured[0].body()).toBe(JSON.stringify({ request: { UserID: "[redacted]" }, data: [] }));
  });

  it("doesn't capture cache hits again", async () => {
    const sink = recordingSink();
    setResponseSink(sink);
    stubFetch("{}");
    const api = client();
    await api.get("series");
    const { sources } = await trackSources(() => api.get("series"));
    expect(sink.captured).toHaveLength(1);
    expect(sources[0]).toMatchObject({ cached: true });
    expect(sources[0]).not.toHaveProperty("responseKey");
  });

  it("captures error responses and links them from the failed source", async () => {
    const sink = recordingSink();
    setResponseSink(sink);
    stubFetch("upstream exploded", { status: 500 });
    const { result, sources } = await trackSources(() => client().get("series").catch((e: Error) => e));
    expect(result).toBeInstanceOf(Error);
    expect(sink.captured[0].body()).toBe("upstream exploded");
    expect(sources[0]).toMatchObject({ status: 500, responseKey: "stored/1", error: expect.stringContaining("HTTP 500") });
  });

  it("records the size but no key when the sink drops the body", async () => {
    setResponseSink(recordingSink(false));
    stubFetch("[]");
    const { sources } = await trackSources(() => client().get("series"));
    expect(sources[0]).toMatchObject({ responseBytes: 2 });
    expect(sources[0]).not.toHaveProperty("responseKey");
  });

  it("still returns the data when the sink throws", async () => {
    setResponseSink({ capture: () => { throw new Error("sink broke"); }, close: async () => {} });
    stubFetch("[1]");
    await expect(client().get("series")).resolves.toEqual([1]);
  });

  it("keeps keys and sizes out of the model-visible meta.sources", async () => {
    setResponseSink(recordingSink());
    stubFetch("{}");
    const { sources } = await trackSources(() => client().get("series"));
    const served = JSON.parse(attachSources(JSON.stringify({ data: 1 }), sources) as string);
    expect(served.meta.sources).toEqual([{ url: "https://api.test/v1/series", fetchedAt: expect.any(String) }]);
  });
});
