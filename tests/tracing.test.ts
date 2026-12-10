/**
 * Request-path spans (src/shared/tracing.ts), recorded with an in-memory
 * exporter. Without a registered SDK they are no-ops: tracing-noop.test.ts.
 */

import { context, SpanStatusCode, trace } from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import { InMemorySpanExporter, SimpleSpanProcessor, TracerProvider, type ReadableSpan } from "@opentelemetry/sdk-trace";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ToolCallError } from "../src/server/errors.js";
import { serveTool, traceTool } from "../src/server/serve-tool.js";
import { createClient } from "../src/shared/client.js";

const exporter = new InMemorySpanExporter();

beforeAll(() => {
  context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable());
  trace.setGlobalTracerProvider(new TracerProvider({ spanProcessors: [new SimpleSpanProcessor({ exporter })] }));
});

afterEach(() => {
  exporter.reset();
  vi.unstubAllGlobals();
});

const spanNamed = (name: string): ReadableSpan => {
  const span = exporter.getFinishedSpans().find(s => s.name === name);
  if (!span) throw new Error(`no span "${name}" in ${exporter.getFinishedSpans().map(s => s.name).join(", ")}`);
  return span;
};
const parentOf = (span: ReadableSpan) => span.parentSpanContext?.spanId;

let n = 0;
const client = () => createClient({ baseUrl: "https://api.test/v1", name: `tracing-${++n}` });

describe("tool spans", () => {
  it("wraps a served data tool, with source and budget stages as children", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response('{"value":1}')));
    const api = client();
    const tool = traceTool(serveTool({
      name: "demo_tool",
      execute: async (_args: unknown, _ctx: unknown) => JSON.stringify({ summary: "ok", rows: await api.get("/rows", { q: "1" }) }),
    }, 150_000));

    await tool.execute({}, {});

    const call = spanNamed("tools/call demo_tool");
    expect(call.attributes).toMatchObject({ "mcp.method.name": "tools/call", "gen_ai.operation.name": "execute_tool", "gen_ai.tool.name": "demo_tool" });
    for (const stage of ["sources.attach", "response.fit", "cache.get", "rate_limit.wait", "cache.set"]) {
      expect(parentOf(spanNamed(stage))).toBe(call.spanContext().spanId);
    }
    expect(spanNamed("sources.attach").attributes["govdata.sources"]).toBe(1);
    expect(spanNamed("response.fit").attributes).toMatchObject({ "govdata.response.shortened": false });
  });

  it("marks a failed call with its error kind", async () => {
    const tool = traceTool({ name: "failing_tool", execute: async (_args: unknown, _ctx: unknown) => { throw new ToolCallError("invalid_args", "bad"); } });

    await expect(tool.execute({}, {})).rejects.toThrow("bad");

    const call = spanNamed("tools/call failing_tool");
    expect(call.status.code).toBe(SpanStatusCode.ERROR);
    expect(call.attributes["error.type"]).toBe("invalid_args");
    expect(call.events.map(e => e.name)).toContain("exception");
  });

  it("records a shortened result", async () => {
    const tool = serveTool({ name: "big_tool", execute: async (_args: unknown, _ctx: unknown) => JSON.stringify({ items: Array.from({ length: 500 }, (_, i) => ({ i })) }) }, 1_000);

    await tool.execute({}, {});

    expect(spanNamed("response.fit").attributes).toMatchObject({ "govdata.response.shortened": true });
  });
});

describe("client spans", () => {
  it("records cache misses and hits with the URL without credentials", async () => {
    vi.stubEnv("TRACING_TEST_KEY", "secret-key");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}")));
    const api = createClient({
      baseUrl: "https://api.test/v1", name: `tracing-${++n}`, auth: { type: "query", envParams: { api_key: "TRACING_TEST_KEY" } },
    });

    await api.get("/a", { q: "1" });
    await api.get("/a", { q: "1" });

    const gets = exporter.getFinishedSpans().filter(s => s.name === "cache.get");
    expect(gets.map(s => s.attributes["govdata.cache.hit"])).toEqual([false, true]);
    expect(gets[0].attributes["url.full"]).toBe("https://api.test/v1/a?q=1");
    expect(exporter.getFinishedSpans().filter(s => s.name === "rate_limit.wait")).toHaveLength(1);
    vi.unstubAllEnvs();
  });
});
