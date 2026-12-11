/**
 * Why a tool call failed, as one word the usage log can group by
 * (`tool_calls.error_kind`), derived from the error and the upstream requests
 * the call made.
 */

import { UserError } from "fastmcp";
import { InvalidRequestError, MissingCredentialsError, RateLimitedError, UpstreamError, isTransientStatus } from "../shared/errors.js";
import type { SourceRecord } from "../shared/request-context.js";

export const ERROR_KINDS = [
  "invalid_args", "unknown_tool", "missing_credentials", "upstream_error", "upstream_unavailable",
  "rate_limited", "script_error", "internal",
] as const;

export type ErrorKind = (typeof ERROR_KINDS)[number];

/** A failure the server raises itself, shown to the caller as is (a UserError) and logged as `kind`. */
export class ToolCallError extends UserError {
  constructor(readonly kind: ErrorKind, message: string) {
    super(message);
  }
}

/** A UserError (shown to the caller as is) whose kind comes from the error it wraps. */
export function wrapError(message: string, cause: unknown): UserError {
  const error = new UserError(message);
  error.cause = cause;
  return error;
}

function kindOf(error: unknown, wraps: boolean): ErrorKind | null {
  if (error instanceof ToolCallError) return error.kind;
  if (error instanceof InvalidRequestError) return "invalid_args";
  if (error instanceof MissingCredentialsError) return "missing_credentials";
  if (error instanceof RateLimitedError) return "rate_limited";
  if (error instanceof UpstreamError) return error.transient ? "upstream_unavailable" : "upstream_error";
  // Tools throw UserError for arguments the schema can't express ("give a company or a cik").
  if (error instanceof UserError && !wraps) return "invalid_args";
  return null;
}

/**
 * The innermost recognized error in the `cause` chain decides. When none is
 * recognized but an upstream request failed (a tool that turned an upstream
 * error into its own message), the last failed request decides.
 */
export function classifyError(error: unknown, sources: readonly SourceRecord[] = []): ErrorKind {
  const chain: unknown[] = [];
  for (let e = error; e != null && chain.length < 10 && !chain.includes(e); e = (e as { cause?: unknown }).cause) chain.push(e);
  for (let i = chain.length - 1; i >= 0; i--) {
    const kind = kindOf(chain[i], i < chain.length - 1);
    if (kind) return kind;
  }
  const failed = sources.filter(s => s.error).at(-1);
  if (failed) return isTransientStatus(failed.status) ? "upstream_unavailable" : "upstream_error";
  return "internal";
}
