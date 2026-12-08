/**
 * One row of usage data per tool call, built from what the server knows when
 * the call finishes. Pure: no I/O, so it is tested without a database.
 *
 * Field names are the `tool_calls` column names (migrations/001_tool_calls.sql).
 */

import type { ServerSession } from "../http-auth.js";
import { resultText, wasShortened } from "../response-budget.js";
import type { SourceRecord } from "../../shared/request-context.js";

export interface ToolCallRecord {
  occurred_at: string;
  tool_name: string;
  module: string | null;
  via: string | null;
  args: unknown;
  status: "ok" | "error";
  error_message: string | null;
  duration_ms: number;
  response_bytes: number | null;
  truncated: boolean;
  upstream_requests: number;
  cache_hits: number;
  sources: SourceRecord[];
  ip: string | null;
  user_agent: string | null;
  country: string | null;
  region: string | null;
  region_code: string | null;
  city: string | null;
  postal_code: string | null;
  timezone: string | null;
  continent: string | null;
  latitude: number | null;
  longitude: number | null;
  client_name: string | null;
  client_version: string | null;
  session_id: string | null;
  request_id: string | null;
  transport: string;
  tool_mode: string;
  server_version: string;
}

/** Columns written for each record, in table order. */
export const TOOL_CALL_COLUMNS = [
  "occurred_at", "tool_name", "module", "via", "args", "status", "error_message", "duration_ms",
  "response_bytes", "truncated", "upstream_requests", "cache_hits", "sources",
  "ip", "user_agent", "country", "region", "region_code", "city", "postal_code", "timezone", "continent",
  "latitude", "longitude", "client_name", "client_version", "session_id", "request_id",
  "transport", "tool_mode", "server_version",
] as const satisfies readonly (keyof ToolCallRecord)[];

export const MAX_ERROR_MESSAGE_LENGTH = 2000;

/** What a tool call looked like, as seen by the usage wrapper. */
export interface ToolCallObservation {
  toolName: string;
  args: unknown;
  startedAt: number;
  finishedAt: number;
  outcome: { ok: true; result: unknown } | { ok: false; error: unknown };
  sources: SourceRecord[];
  session?: ServerSession;
  client?: { name?: string; version?: string };
  sessionId?: string;
  requestId?: string;
}

/** Facts about this server, the same for every call. */
export interface ServerFacts {
  transport: string;
  toolMode: string;
  serverVersion: string;
  /** Module that owns a tool name, or null for server tools. */
  moduleOf: (toolName: string) => string | null;
}

/** Tools that run another tool by name; the row records the tool they ran. */
const DISPATCHERS: Record<string, { name: string; args?: string }> = {
  call_tool: { name: "name", args: "arguments" },
  code_mode: { name: "tool" },
};

/** The data tool a call reached, and the dispatcher it came through, if any. */
export function resolveTarget(toolName: string, args: unknown): { toolName: string; args: unknown; via: string | null } {
  const dispatcher = DISPATCHERS[toolName];
  const fields = args && typeof args === "object" ? (args as Record<string, unknown>) : undefined;
  const target = dispatcher && fields?.[dispatcher.name];
  if (typeof target !== "string") return { toolName, args, via: null };
  return { toolName: target, args: dispatcher.args ? (fields?.[dispatcher.args] ?? {}) : args, via: toolName };
}

function errorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.length > MAX_ERROR_MESSAGE_LENGTH ? `${message.slice(0, MAX_ERROR_MESSAGE_LENGTH)}…` : message;
}

export function buildToolCallRecord(call: ToolCallObservation, server: ServerFacts): ToolCallRecord {
  const target = resolveTarget(call.toolName, call.args);
  const caller = call.session?.caller;
  const ok = call.outcome.ok;
  const result = call.outcome.ok ? call.outcome.result : undefined;
  return {
    occurred_at: new Date(call.startedAt).toISOString(),
    tool_name: target.toolName,
    module: server.moduleOf(target.toolName),
    via: target.via,
    args: target.args ?? {},
    status: ok ? "ok" : "error",
    error_message: call.outcome.ok ? null : errorMessage(call.outcome.error),
    duration_ms: Math.max(0, Math.round(call.finishedAt - call.startedAt)),
    response_bytes: ok ? Buffer.byteLength(resultText(result), "utf8") : null,
    truncated: ok && wasShortened(result),
    upstream_requests: call.sources.length,
    cache_hits: call.sources.filter(s => s.cached).length,
    sources: call.sources,
    ip: caller?.ip ?? null,
    user_agent: caller?.userAgent ?? null,
    country: caller?.country ?? null,
    region: caller?.region ?? null,
    region_code: caller?.regionCode ?? null,
    city: caller?.city ?? null,
    postal_code: caller?.postalCode ?? null,
    timezone: caller?.timezone ?? null,
    continent: caller?.continent ?? null,
    latitude: caller?.latitude ?? null,
    longitude: caller?.longitude ?? null,
    client_name: call.client?.name ?? null,
    client_version: call.client?.version ?? null,
    session_id: call.sessionId ?? null,
    request_id: call.requestId ?? null,
    transport: server.transport,
    tool_mode: server.toolMode,
    server_version: server.serverVersion,
  };
}
