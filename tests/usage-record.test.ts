/**
 * Usage records for tool calls (src/server/usage/record.ts).
 */

import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import {
  MAX_ERROR_MESSAGE_LENGTH, TOOL_CALL_COLUMNS, buildToolCallRecord, resolveTarget,
  type ServerFacts, type ToolCallObservation,
} from "../src/server/usage/record.js";

const server: ServerFacts = {
  transport: "httpStream",
  toolMode: "full",
  serverVersion: "1.2.3",
  moduleOf: name => (name.startsWith("fred_") ? "fred" : null),
};

const caller = {
  ip: "203.0.113.7", userAgent: "claude-code/2.1", country: "US", region: "Ohio", regionCode: "OH",
  city: "Columbus", postalCode: "43215", timezone: "America/New_York", continent: "NA", latitude: 39.96, longitude: -83,
};

const call = (overrides: Partial<ToolCallObservation> = {}): ToolCallObservation => ({
  toolName: "fred_series_data",
  args: { series_id: "GDP" },
  startedAt: Date.parse("2026-12-08T12:00:00Z"),
  finishedAt: Date.parse("2026-12-08T12:00:00.250Z"),
  outcome: { ok: true, result: { content: [{ type: "text", text: '{"rows":[1,2]}' }] } },
  sources: [
    { url: "https://api.stlouisfed.org/a", method: "GET", fetchedAt: 1, cached: true },
    { url: "https://api.stlouisfed.org/b", method: "GET", fetchedAt: 2, cached: false },
  ],
  session: { authenticated: true, caller },
  client: { name: "claude-ai", version: "0.9" },
  sessionId: "s-1",
  requestId: "7",
  ...overrides,
});

describe("buildToolCallRecord", () => {
  it("records who, where, how and what for a successful call", () => {
    expect(buildToolCallRecord(call(), server)).toEqual({
      occurred_at: "2026-12-08T12:00:00.000Z",
      tool_name: "fred_series_data",
      module: "fred",
      via: null,
      args: { series_id: "GDP" },
      status: "ok",
      error_message: null,
      duration_ms: 250,
      response_bytes: 14,
      truncated: false,
      upstream_requests: 2,
      cache_hits: 1,
      sources: call().sources,
      ip: "203.0.113.7",
      user_agent: "claude-code/2.1",
      country: "US",
      region: "Ohio",
      region_code: "OH",
      city: "Columbus",
      postal_code: "43215",
      timezone: "America/New_York",
      continent: "NA",
      latitude: 39.96,
      longitude: -83,
      client_name: "claude-ai",
      client_version: "0.9",
      session_id: "s-1",
      request_id: "7",
      transport: "httpStream",
      tool_mode: "full",
      server_version: "1.2.3",
    });
  });

  it("records errors, capping long messages", () => {
    const record = buildToolCallRecord(call({ outcome: { ok: false, error: new Error("x".repeat(5000)) } }), server);
    expect(record.status).toBe("error");
    expect(record.error_message).toHaveLength(MAX_ERROR_MESSAGE_LENGTH + 1);
    expect([record.response_bytes, record.truncated]).toEqual([null, false]);
  });

  it("marks results the size budget shortened", () => {
    const result = { content: [{ type: "text", text: '{"truncatedToFit":{"rows":10}}' }] };
    expect(buildToolCallRecord(call({ outcome: { ok: true, result } }), server).truncated).toBe(true);
    expect(buildToolCallRecord(call({ outcome: { ok: true, result: "abc… [response shortened from 9 to fit 3 bytes.]" } }), server).truncated).toBe(true);
  });

  it("leaves caller and client fields empty without a session (stdio)", () => {
    const record = buildToolCallRecord(call({ session: undefined, client: undefined, sessionId: undefined, requestId: undefined }), server);
    expect([record.ip, record.country, record.client_name, record.session_id]).toEqual([null, null, null, null]);
  });

  it("records the data tool a dispatcher ran", () => {
    const viaCallTool = buildToolCallRecord(call({ toolName: "call_tool", args: { name: "fred_search", arguments: { q: "gdp" } } }), server);
    expect([viaCallTool.tool_name, viaCallTool.module, viaCallTool.via, viaCallTool.args]).toEqual(["fred_search", "fred", "call_tool", { q: "gdp" }]);
  });
});

describe("resolveTarget", () => {
  it("keeps code_mode's own arguments (the script and the tool's arguments)", () => {
    const args = { tool: "fred_series_data", tool_args: { series_id: "GDP" }, code: "console.log(1)" };
    expect(resolveTarget("code_mode", args)).toEqual({ toolName: "fred_series_data", args, via: "code_mode" });
  });

  it("defaults call_tool arguments to an empty object", () => {
    expect(resolveTarget("call_tool", { name: "fred_search" })).toEqual({ toolName: "fred_search", args: {}, via: "call_tool" });
  });

  it("leaves other tools, and dispatchers without a target name, as they are", () => {
    expect(resolveTarget("find_tools", { query: "gdp" })).toEqual({ toolName: "find_tools", args: { query: "gdp" }, via: null });
    expect(resolveTarget("call_tool", { name: 42 })).toEqual({ toolName: "call_tool", args: { name: 42 }, via: null });
  });
});

describe("TOOL_CALL_COLUMNS", () => {
  it("lists every record field once", () => {
    const fields = Object.keys(buildToolCallRecord(call(), server)).sort();
    expect([...TOOL_CALL_COLUMNS].sort()).toEqual(fields);
  });

  it("matches the columns the migration creates", () => {
    const sql = readFileSync(new URL("../migrations/001_tool_calls.sql", import.meta.url), "utf8");
    const created = [...sql.matchAll(/^\s{2}([a-z_]+)\s+(?:bigint|timestamptz|text|jsonb|integer|boolean|inet|double precision)\b/gm)]
      .map(m => m[1])
      .filter(c => c !== "id");
    expect(created.sort()).toEqual([...TOOL_CALL_COLUMNS].sort());
  });
});
