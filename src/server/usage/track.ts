/**
 * Wraps a tool so every call is recorded as usage. The caller always gets the
 * tool's own result or error; recording problems are logged, never thrown.
 */

import type { ToolCallContext } from "../context-columns.js";
import { trackSources } from "../../shared/request-context.js";
import { buildToolCallRecord, type ServerFacts } from "./record.js";
import type { UsageSink } from "./sink.js";

export interface UsageTracking {
  sink: UsageSink;
  server: ServerFacts;
  log?: (message: string) => void;
}

type Outcome = { ok: true; result: unknown } | { ok: false; error: unknown };

export function trackUsage<T extends { name: string; execute: (args: any, ctx: any) => unknown }>(tool: T, usage: UsageTracking): T {
  return {
    ...tool,
    execute: async (args: unknown, ctx: ToolCallContext | undefined) => {
      const startedAt = Date.now();
      const { result: outcome, sources } = await trackSources(async (): Promise<Outcome> => {
        try {
          return { ok: true, result: await tool.execute(args, ctx) };
        } catch (error) {
          return { ok: false, error };
        }
      });
      try {
        usage.sink.record(buildToolCallRecord({
          toolName: tool.name,
          args,
          startedAt,
          finishedAt: Date.now(),
          outcome,
          sources,
          context: ctx,
        }, usage.server));
      } catch (error) {
        (usage.log ?? console.error)(`usage: could not record ${tool.name}: ${(error as Error).message}`);
      }
      if (!outcome.ok) throw outcome.error;
      return outcome.result;
    },
  };
}
