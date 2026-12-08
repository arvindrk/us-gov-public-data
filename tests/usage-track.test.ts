/**
 * Recording tool calls as usage (src/server/usage/track.ts).
 */

import { describe, it, expect, vi } from "vitest";
import { recordSource } from "../src/shared/request-context.js";
import { serveTool } from "../src/server/serve-tool.js";
import { trackUsage, type UsageTracking } from "../src/server/usage/track.js";
import type { ToolCallRecord } from "../src/server/usage/record.js";

function tracking(record: (row: ToolCallRecord) => void = () => {}): UsageTracking & { rows: ToolCallRecord[] } {
  const rows: ToolCallRecord[] = [];
  return {
    rows,
    sink: { record: row => { rows.push(row); record(row); }, close: async () => {} },
    server: { transport: "httpStream", toolMode: "full", serverVersion: "1.0.0", moduleOf: () => "fred" },
    log: () => {},
  };
}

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
    expect(usage.rows[0]).toMatchObject({ status: "error", error_message: "upstream 503" });
  });

  it("still returns the result when recording fails", async () => {
    const log = vi.fn();
    const usage = { ...tracking(() => { throw new Error("buffer exploded"); }), log };
    const tool = { name: "fred_search", execute: async (_args: unknown, _ctx?: unknown) => "ok" };
    await expect(trackUsage(tool, usage).execute({}, undefined)).resolves.toBe("ok");
    expect(log).toHaveBeenCalledWith("usage: could not record fred_search: buffer exploded");
  });
});
