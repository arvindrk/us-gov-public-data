/**
 * Recording tool calls as usage (src/server/usage/track.ts).
 */

import { describe, it, expect, vi } from "vitest";
import { recordSource } from "../src/shared/request-context.js";
import { serveTool } from "../src/server/serve-tool.js";
import { UserError } from "fastmcp";
import { z } from "zod";
import { passRejections, rejectedRequestRecorder, trackUsage, type UsageTracking } from "../src/server/usage/track.js";
import type { ApiModule } from "../src/shared/types.js";
import { moduleDirs } from "./helpers.js";
import type { ToolCallRecord } from "../src/server/usage/record.js";

function tracking(record: (row: ToolCallRecord) => void = () => {}): UsageTracking & { rows: ToolCallRecord[] } {
  const rows: ToolCallRecord[] = [];
  return {
    rows,
    sink: { record: row => { rows.push(row); record(row); }, close: async () => {} },
    server: { transport: "httpStream", toolMode: "full", serverVersion: "1.0.0", serverCommit: null, moduleOf: () => "fred" },
    log: () => {},
  };
}

/** Rows are built after the call returns: wait for that turn of the event loop. */
const recorded = () => new Promise(resolve => setImmediate(resolve));

const source = { url: "https://api.stlouisfed.org/x", method: "GET" as const, fetchedAt: 1, cached: true };
const ctx = {
  session: { authenticated: true as const, caller: { ip: "203.0.113.7" } as never },
  client: { version: { name: "cursor", version: "2.0" } },
  sessionId: "s-1",
  requestId: "9",
};

describe("trackUsage", () => {
  it("returns the tool's result and records the call with its upstream requests", async () => {
    const usage = tracking();
    const tool = { name: "fred_search", execute: async (_args: unknown, _ctx?: unknown) => { recordSource(source); return "ok"; } };
    // The data tool path: serveTool tracks sources too, and both must see them.
    const served = trackUsage(serveTool(tool, 0), usage);
    await expect(served.execute({ q: "gdp" }, ctx)).resolves.toBe("ok");
    expect(usage.rows).toHaveLength(0);
    await recorded();
    expect(usage.rows).toHaveLength(1);
    expect(usage.rows[0]).toMatchObject({
      tool_name: "fred_search", args: { q: "gdp" }, status: "ok", upstream_requests: 1, cache_hits: 1,
      ip: "203.0.113.7", client_name: "cursor", client_version: "2.0", session_id: "s-1", request_id: "9",
    });
  });

  it("rethrows the tool's error after recording it", async () => {
    const usage = tracking();
    const failure = new Error("upstream 503");
    const tool = { name: "fred_search", execute: async (_args: unknown, _ctx?: unknown) => { throw failure; } };
    await expect(trackUsage(tool, usage).execute({}, ctx)).rejects.toBe(failure);
    await recorded();
    expect(usage.rows[0]).toMatchObject({ status: "error", error_message: "upstream 503" });
  });

  it("still returns the result when recording fails", async () => {
    const log = vi.fn();
    const usage = { ...tracking(() => { throw new Error("buffer exploded"); }), log };
    const tool = { name: "fred_search", execute: async (_args: unknown, _ctx?: unknown) => "ok" };
    await expect(trackUsage(tool, usage).execute({}, undefined)).resolves.toBe("ok");
    await recorded();
    expect(log).toHaveBeenCalledWith("usage: could not record fred_search: buffer exploded");
  });
});

/** What FastMCP does with a call (validate, then execute or answer with the issues). */
async function callLikeFastMcp(tool: { name: string; parameters?: unknown; execute: (args: any, ctx: any) => unknown }, args: unknown) {
  const parsed = await (tool.parameters as z.ZodType)["~standard"].validate(args ?? {});
  if (parsed.issues) return { fastMcpRefused: true };
  return tool.execute(parsed.value, ctx);
}

describe("schema rejections", () => {
  const tool = {
    name: "fred_series_data",
    parameters: z.object({ series_id: z.string(), limit: z.number().int().max(100).default(10) }),
    execute: vi.fn(async (_args: unknown, _ctx?: unknown) => "ok"),
  };

  it("reach the wrapper, which records them with the raw arguments and answers as FastMCP would", async () => {
    const usage = tracking();
    const error = (await Promise.resolve(callLikeFastMcp(trackUsage(tool, usage), { limit: 500 })).catch((e: Error) => e)) as Error;
    expect(error).toBeInstanceOf(UserError);
    expect(error.message).toBe(
      "Tool 'fred_series_data' parameter validation failed: series_id: Invalid input: expected string, received undefined, " +
      "limit: Too big: expected number to be <=100. Please check the parameter types and values according to the tool's schema.",
    );
    expect(tool.execute).not.toHaveBeenCalled();
    await recorded();
    expect(usage.rows[0]).toMatchObject({ status: "error", error_kind: "invalid_args", args: { limit: 500 }, upstream_requests: 0, ip: "203.0.113.7" });
  });

  it("leave valid calls as they were, defaults applied", async () => {
    const usage = tracking();
    await expect(callLikeFastMcp(trackUsage(tool, usage), { series_id: "GDP" })).resolves.toBe("ok");
    expect(tool.execute).toHaveBeenCalledWith({ series_id: "GDP", limit: 10 }, ctx);
    await recorded();
    expect(usage.rows[0]).toMatchObject({ status: "ok", args: { series_id: "GDP", limit: 10 } });
  });

  it("are refused by FastMCP itself when usage isn't tracked", async () => {
    await expect(callLikeFastMcp(tool, { limit: 500 })).resolves.toEqual({ fastMcpRefused: true });
  });

  it("leave every module tool's JSON Schema unchanged", async () => {
    const modules = await Promise.all(moduleDirs.map(async dir => (await import(`../src/apis/${dir}/index.ts`)).default as ApiModule));
    const tools = modules.flatMap(m => m.tools).filter(t => t.parameters);
    expect(tools.length).toBeGreaterThan(300);
    for (const t of tools) {
      const schema = (s: unknown) => z.toJSONSchema(s as z.ZodType, { io: "input", target: "draft-7" });
      expect(schema(passRejections(t.parameters)), t.name).toEqual(schema(t.parameters));
    }
  });
});

describe("rejectedRequestRecorder", () => {
  it("records a rate-limited request once per caller IP per minute", () => {
    const usage = tracking();
    let now = Date.parse("2026-12-09T12:00:10Z");
    const record = rejectedRequestRecorder(usage, () => now);
    const caller = { ip: "203.0.113.7", country: "US" } as never;
    record(caller, "Too many requests (per-minute limit). Retry in 50s.");
    record(caller, "Too many requests (per-minute limit). Retry in 49s.");
    record({ ip: "198.51.100.2" } as never, "Too many requests (per-day limit). Retry in 3600s.");
    now += 60_000;
    record(caller, "Too many requests (per-minute limit). Retry in 50s.");
    expect(usage.rows.map(r => [r.ip, r.occurred_at])).toEqual([
      ["203.0.113.7", "2026-12-09T12:00:10.000Z"],
      ["198.51.100.2", "2026-12-09T12:00:10.000Z"],
      ["203.0.113.7", "2026-12-09T12:01:10.000Z"],
    ]);
    expect(usage.rows[0]).toMatchObject({
      tool_name: null, module: null, status: "error", error_kind: "rate_limited", args: {}, country: "US",
      error_message: "Too many requests (per-minute limit). Retry in 50s.",
    });
  });
});
