/**
 * Wraps a tool so every call is recorded as usage, including calls whose
 * arguments fail the tool's schema. The caller always gets the tool's own
 * result or error; recording problems are logged, never thrown. The row is
 * built after the call returns, so recording adds nothing to its latency.
 */

import type { Caller } from "../caller.js";
import type { ToolCallContext } from "../context-columns.js";
import { ToolCallError } from "../errors.js";
import { log } from "../logger.js";
import { formatPath, isStandardSchema, type ValidationIssue } from "../tool-registry.js";
import { trackSources } from "../../shared/request-context.js";
import { buildToolCallRecord, type ServerFacts, type ToolCallObservation } from "./record.js";
import type { UsageSink } from "./sink.js";

export interface UsageTracking {
  sink: UsageSink;
  server: ServerFacts;
  log?: (message: string) => void;
}

type Outcome = { ok: true; result: unknown } | { ok: false; error: unknown };

const REJECTED = Symbol("rejected arguments");
type Rejection = { [REJECTED]: { input: unknown; issues: readonly ValidationIssue[] } };

const isRejection = (args: unknown): args is Rejection => typeof args === "object" && args !== null && REJECTED in args;

/**
 * The schema, except that arguments it rejects reach `execute`, marked,
 * instead of being refused by FastMCP before any wrapper runs. Everything
 * else, including the JSON Schema clients see, comes from the original.
 */
export function passRejections<S>(schema: S): S {
  if (!isStandardSchema(schema)) return schema;
  const standard = schema["~standard"];
  return Object.create(schema, {
    "~standard": {
      value: {
        ...standard,
        validate: async (input: unknown) => {
          const result = await standard.validate(input);
          return result.issues ? { value: { [REJECTED]: { input, issues: result.issues } } } : result;
        },
      },
    },
  });
}

/** The message FastMCP sends for arguments that fail the schema. */
export function schemaRejectionMessage(toolName: string, issues: readonly ValidationIssue[]): string {
  const details = issues.map(i => `${formatPath(i.path, "root")}: ${i.message}`).join(", ");
  return `Tool '${toolName}' parameter validation failed: ${details}. Please check the parameter types and values according to the tool's schema.`;
}

function record(usage: UsageTracking, call: ToolCallObservation): void {
  try {
    usage.sink.record(buildToolCallRecord(call, usage.server));
  } catch (error) {
    const message = `usage: could not record ${call.toolName ?? "a rejected request"}: ${(error as Error).message}`;
    if (usage.log) usage.log(message);
    else log.error(message);
  }
}

export function trackUsage<T extends { name: string; parameters?: unknown; execute: (args: any, ctx: any) => unknown }>(tool: T, usage: UsageTracking): T {
  return {
    ...tool,
    parameters: passRejections(tool.parameters),
    execute: async (args: unknown, ctx: ToolCallContext | undefined) => {
      const startedAt = Date.now();
      const rejection = isRejection(args) ? args[REJECTED] : undefined;
      const { result: outcome, sources } = await trackSources(async (): Promise<Outcome> => {
        try {
          if (rejection) throw new ToolCallError("invalid_args", schemaRejectionMessage(tool.name, rejection.issues));
          return { ok: true, result: await tool.execute(args, ctx) };
        } catch (error) {
          return { ok: false, error };
        }
      });
      const finishedAt = Date.now();
      // Building the row parses the result; do it after the caller has the result.
      setImmediate(() => record(usage, {
        toolName: tool.name,
        args: rejection ? rejection.input : args,
        startedAt,
        finishedAt,
        outcome,
        sources,
        context: ctx,
      }));
      if (!outcome.ok) throw outcome.error;
      return outcome.result;
    },
  };
}

/**
 * Records requests turned away before any tool ran (over the rate limit), at
 * most one row per caller IP per minute so a flood of them can't flood the table.
 */
export function rejectedRequestRecorder(usage: UsageTracking, now: () => number = Date.now) {
  let minute = -1;
  let seen = new Set<string>();
  return (caller: Caller, message: string): void => {
    const at = now();
    if (Math.floor(at / 60_000) !== minute) {
      minute = Math.floor(at / 60_000);
      seen = new Set();
    }
    const key = caller.ip ?? "unknown";
    if (seen.has(key)) return;
    seen.add(key);
    record(usage, {
      toolName: null,
      args: {},
      startedAt: at,
      finishedAt: at,
      outcome: { ok: false, error: new ToolCallError("rate_limited", message) },
      sources: [],
      context: { session: { authenticated: true, caller } },
    });
  };
}
