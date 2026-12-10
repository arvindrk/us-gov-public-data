/**
 * How a tool is served. A data tool's result gets the upstream requests it
 * made as `meta.sources`, then the size budget is applied. code_mode and
 * other server features call tools through the registry and get the raw
 * result instead. Every registered tool call runs in a span (see
 * src/shared/tracing.ts).
 */

import { trackSources } from "../shared/request-context.js";
import { withSpan } from "../shared/tracing.js";
import { classifyError } from "./errors.js";
import { budgetResult, resultText, wasShortened } from "./response-budget.js";
import { attachSources } from "./sources.js";

type ServedTool = { name: string; execute: (args: any, ctx: any) => unknown };

export function serveTool<T extends ServedTool>(tool: T, maxResponseBytes: number): T {
  return {
    ...tool,
    execute: async (args: unknown, ctx: unknown) => {
      const { result, sources } = await trackSources(async () => tool.execute(args, ctx));
      const withSources = withSpan("sources.attach", { "govdata.sources": sources.length }, () => attachSources(result, sources));
      if (maxResponseBytes <= 0) return withSources;
      return withSpan("response.fit", {}, span => {
        const fitted = budgetResult(withSources, maxResponseBytes);
        if (span.isRecording()) {
          span.setAttribute("govdata.response.bytes", Buffer.byteLength(resultText(withSources)));
          span.setAttribute("govdata.response.shortened", wasShortened(fitted));
        }
        return fitted;
      });
    },
  };
}

/** The tool, each call in a span named per the MCP semantic conventions: `tools/call <tool name>`. */
export function traceTool<T extends ServedTool>(tool: T): T {
  return {
    ...tool,
    execute: (args: unknown, ctx: unknown) => withSpan(
      `tools/call ${tool.name}`,
      { "mcp.method.name": "tools/call", "gen_ai.operation.name": "execute_tool", "gen_ai.tool.name": tool.name },
      async span => {
        try {
          return await tool.execute(args, ctx);
        } catch (error) {
          span.setAttribute("error.type", classifyError(error));
          throw error;
        }
      },
    ),
  };
}
