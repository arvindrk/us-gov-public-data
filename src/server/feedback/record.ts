/**
 * A feedback row from a submit_feedback call. Pure: tested without a database.
 *
 * Field names are the `feedback` column names (migrations/002_feedback.sql and 004_server_commit.sql).
 */

import { contextColumns, type ContextColumns, type ToolCallContext } from "../context-columns.js";

export const FEEDBACK_KINDS = ["missing_data", "data_format", "bug", "improvement", "other"] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];

export interface FeedbackInput {
  kind: FeedbackKind;
  summary: string;
  details: string;
  tool_name?: string;
  contact?: string;
}

export interface FeedbackRecord extends ContextColumns {
  kind: FeedbackKind;
  summary: string;
  details: string;
  tool_name: string | null;
  contact: string | null;
  server_version: string;
  server_commit: string | null;
}

/** Columns written for each record; id, created_at and status take their defaults. */
export const FEEDBACK_COLUMNS = [
  "kind", "summary", "details", "tool_name", "contact",
  "ip", "user_agent", "country", "region", "region_code", "city", "postal_code", "timezone", "continent",
  "latitude", "longitude", "client_name", "client_version", "session_id", "server_version", "server_commit",
] as const satisfies readonly (keyof FeedbackRecord)[];

const optional = (value: string | undefined) => value?.trim() || null;

export function buildFeedbackRecord(input: FeedbackInput, ctx: ToolCallContext | undefined, serverVersion: string, serverCommit: string | null = null): FeedbackRecord {
  return {
    kind: input.kind,
    summary: input.summary.trim(),
    details: input.details.trim(),
    tool_name: optional(input.tool_name),
    contact: optional(input.contact),
    ...contextColumns(ctx),
    server_version: serverVersion,
    server_commit: serverCommit,
  };
}
