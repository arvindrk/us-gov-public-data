/**
 * One row of usage data per tool call, built from what the server knows when
 * the call finishes. Pure: no I/O, so it is tested without a database.
 *
 * Field names are the `tool_calls` column names (migrations/001_tool_calls.sql
 * 003_error_kind.sql and 004_server_commit.sql).
 */

import { contextColumns, type ContextColumns, type ToolCallContext } from "../context-columns.js";
import { classifyError, type ErrorKind } from "../errors.js";
import { resultText, wasShortened } from "../response-budget.js";
import type { SourceRecord } from "../../shared/request-context.js";

export interface ToolCallRecord extends ContextColumns {
  occurred_at: string;
  /** Null for a request turned away before its tool was known (rate limited). */
  tool_name: string | null;
  module: string | null;
  via: string | null;
  args: unknown;
  status: "ok" | "error";
  error_kind: ErrorKind | null;
  error_message: string | null;
  /** The result's `dataType` (table, list, record, empty, …), when it has one. */
  result_type: string | null;
  /** The result's `summary`, shortened. */
  result_summary: string | null;
  duration_ms: number;
  response_bytes: number | null;
  truncated: boolean;
  upstream_requests: number;
  cache_hits: number;
  sources: SourceRecord[];
  request_id: string | null;
  transport: string;
  tool_mode: string;
  server_version: string;
  server_commit: string | null;
}

/** Columns written for each record, in table order. */
export const TOOL_CALL_COLUMNS = [
  "occurred_at", "tool_name", "module", "via", "args", "status", "error_kind", "error_message",
  "result_type", "result_summary", "duration_ms",
  "response_bytes", "truncated", "upstream_requests", "cache_hits", "sources",
  "ip", "user_agent", "country", "region", "region_code", "city", "postal_code", "timezone", "continent",
  "latitude", "longitude", "client_name", "client_version", "session_id", "request_id",
  "transport", "tool_mode", "server_version", "server_commit",
] as const satisfies readonly (keyof ToolCallRecord)[];

export const MAX_ERROR_MESSAGE_LENGTH = 2000;
export const MAX_RESULT_SUMMARY_LENGTH = 500;

/** What a tool call looked like, as seen by the usage wrapper. */
export interface ToolCallObservation {
  toolName: string | null;
  args: unknown;
  startedAt: number;
  finishedAt: number;
  outcome: { ok: true; result: unknown } | { ok: false; error: unknown };
  sources: SourceRecord[];
  context?: ToolCallContext;
}

/** Facts about this server, the same for every call. */
export interface ServerFacts {
  transport: string;
  toolMode: string;
  serverVersion: string;
  serverCommit: string | null;
  /** Module that owns a tool name, or null for server tools. */
  moduleOf: (toolName: string) => string | null;
}

/** Tools that run another tool by name; the row records the tool they ran. */
const DISPATCHERS: Record<string, { name: string; args?: string }> = {
  call_tool: { name: "name", args: "arguments" },
  code_mode: { name: "tool" },
};

/** The data tool a call reached, and the dispatcher it came through, if any. */
export function resolveTarget(toolName: string | null, args: unknown): { toolName: string | null; args: unknown; via: string | null } {
  const dispatcher = toolName === null ? undefined : DISPATCHERS[toolName];
  const fields = args && typeof args === "object" ? (args as Record<string, unknown>) : undefined;
  const target = dispatcher && fields?.[dispatcher.name];
  if (!dispatcher || typeof target !== "string") return { toolName, args, via: null };
  return { toolName: target, args: dispatcher.args ? (fields?.[dispatcher.args] ?? {}) : args, via: toolName };
}

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max)}…` : text);

/** The `dataType` and `summary` of a JSON result envelope (src/shared/response.ts); null for other results. */
export function resultFacts(text: string): { result_type: string | null; result_summary: string | null } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { result_type: null, result_summary: null };
  }
  const envelope = parsed && typeof parsed === "object" ? (parsed as { dataType?: unknown; summary?: unknown }) : {};
  return {
    result_type: typeof envelope.dataType === "string" ? envelope.dataType : null,
    result_summary: typeof envelope.summary === "string" ? clip(envelope.summary, MAX_RESULT_SUMMARY_LENGTH) : null,
  };
}

export function buildToolCallRecord(call: ToolCallObservation, server: ServerFacts): ToolCallRecord {
  const target = resolveTarget(call.toolName, call.args);
  const { outcome } = call;
  const text = outcome.ok ? resultText(outcome.result) : "";
  return {
    occurred_at: new Date(call.startedAt).toISOString(),
    tool_name: target.toolName,
    module: target.toolName === null ? null : server.moduleOf(target.toolName),
    via: target.via,
    args: target.args ?? {},
    status: outcome.ok ? "ok" : "error",
    error_kind: outcome.ok ? null : classifyError(outcome.error, call.sources),
    error_message: outcome.ok ? null : clip(outcome.error instanceof Error ? outcome.error.message : String(outcome.error), MAX_ERROR_MESSAGE_LENGTH),
    ...(outcome.ok ? resultFacts(text) : { result_type: null, result_summary: null }),
    duration_ms: Math.max(0, Math.round(call.finishedAt - call.startedAt)),
    response_bytes: outcome.ok ? Buffer.byteLength(text, "utf8") : null,
    truncated: outcome.ok && wasShortened(outcome.result),
    upstream_requests: call.sources.length,
    cache_hits: call.sources.filter(s => s.cached).length,
    sources: call.sources,
    ...contextColumns(call.context),
    request_id: call.context?.requestId ?? null,
    transport: server.transport,
    tool_mode: server.toolMode,
    server_version: server.serverVersion,
    server_commit: server.serverCommit,
  };
}
