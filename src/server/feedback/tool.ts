/**
 * submit_feedback: lets an agent report data it could not find, formats that
 * don't fit, broken tools, or improvements. Offered only on the public server
 * with a database. People are pointed to GitHub Issues instead.
 */

import { UserError, type Tool } from "fastmcp";
import { z } from "zod";
import type { ToolCallContext } from "../context-columns.js";
import type { Query } from "../database.js";
import type { ServerSession } from "../http-auth.js";
import { log as serverLog } from "../logger.js";
import { CallerRateLimiter, type RateLimits } from "../rate-limit.js";
import { REPOSITORY_URL } from "../../shared/version.js";
import { FEEDBACK_KINDS, buildFeedbackRecord } from "./record.js";
import { insertFeedback } from "./store.js";

export const FEEDBACK_TOOL_NAME = "submit_feedback";
export const ISSUES_URL = `${REPOSITORY_URL}/issues/new/choose`;

/** On top of the per-caller tool-call limit: an agent stuck in a loop must not flood the table. */
export const FEEDBACK_RATE_LIMITS: RateLimits = { perMinute: 3, perDay: 20 };

export const feedbackParameters = z.object({
  kind: z.enum(FEEDBACK_KINDS).describe(
    "missing_data: data or an API that no tool provides. data_format: a result's shape, fields or units don't fit the need. " +
    "bug: a tool errors or returns wrong data. improvement: a better way an existing tool could work. other: anything else.",
  ),
  summary: z.string().trim().min(1).max(200).describe("One line, e.g. 'County-level unemployment by month'"),
  details: z.string().trim().min(1).max(5000).describe(
    "What was needed and why, what was tried, and what came back. Include tool names and arguments where relevant.",
  ),
  tool_name: z.string().trim().max(100).optional().describe("The tool this is about, if any"),
  contact: z.string().trim().max(200).optional().describe(
    "How to reach the person, only if they explicitly gave it and asked to be contacted. Never infer or add personal details.",
  ),
});

export interface FeedbackToolOptions {
  query: Query;
  serverVersion: string;
  serverCommit?: string | null;
  limiter?: CallerRateLimiter;
  log?: (message: string) => void;
}

export function feedbackTool({
  query, serverVersion, serverCommit = null, limiter = new CallerRateLimiter(FEEDBACK_RATE_LIMITS), log = message => serverLog.error(message),
}: FeedbackToolOptions): Tool<ServerSession, typeof feedbackParameters> {
  return {
    name: FEEDBACK_TOOL_NAME,
    description:
      "Send feedback to the maintainers of this server: data or APIs it doesn't cover, results in a format that doesn't fit, " +
      "tools that fail or return wrong data, or ideas for improvement. Use it when a user's need can't be met with the available tools. " +
      `Returns a reference number. People can also open an issue at ${ISSUES_URL}.`,
    annotations: {
      title: "Send Feedback",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    parameters: feedbackParameters,
    execute: async (input, ctx) => {
      const decision = limiter.check(ctx.session?.caller?.ip ?? "unknown");
      if (!decision.allowed) {
        throw new UserError(`Feedback limit reached. Try again in ${decision.retryAfterSeconds}s, or open an issue at ${ISSUES_URL}.`);
      }
      const record = buildFeedbackRecord(input, ctx as ToolCallContext, serverVersion, serverCommit);
      try {
        const id = await insertFeedback(query, record);
        return `Recorded as feedback #${id}. Thank you: the maintainers review every submission.`;
      } catch (error) {
        log(`feedback: saving failed: ${(error as Error).message}`);
        throw new UserError(`Feedback could not be saved right now. Try again later, or open an issue at ${ISSUES_URL}.`);
      }
    },
  };
}
