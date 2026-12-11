/**
 * Why a tool call failed, as logged in tool_calls.error_kind (src/server/errors.ts).
 */

import { describe, it, expect } from "vitest";
import { UserError } from "fastmcp";
import { ToolCallError, classifyError, wrapError } from "../src/server/errors.js";
import { InvalidRequestError, MissingCredentialsError, RateLimitedError, UpstreamError } from "../src/shared/errors.js";
import type { SourceRecord } from "../src/shared/request-context.js";

const failed = (status?: number): SourceRecord => ({ url: "https://api.test/x", method: "GET", fetchedAt: 1, cached: false, status, error: "failed" });

describe("classifyError", () => {
  it.each([
    ["a schema or registry rejection", new ToolCallError("invalid_args", "bad"), "invalid_args"],
    ["an SDK pre-flight check", new InvalidRequestError("bea: Year must be …"), "invalid_args"],
    ["a tool's own argument check", new UserError("Give a company or a cik."), "invalid_args"],
    ["a missing key", new MissingCredentialsError("API key required"), "missing_credentials"],
    ["a 4xx", new UpstreamError("HTTP 400", 400), "upstream_error"],
    ["an error in a 200 body", new UpstreamError("bea: No data exists", 200), "upstream_error"],
    ["a 5xx", new UpstreamError("HTTP 502", 502), "upstream_unavailable"],
    ["rate limiting upstream", new UpstreamError("HTTP 429", 429), "upstream_unavailable"],
    ["a timeout or network error", new UpstreamError("timed out"), "upstream_unavailable"],
    ["an unknown tool", new ToolCallError("unknown_tool", "nope"), "unknown_tool"],
    ["our rate limit", new ToolCallError("rate_limited", "slow down"), "rate_limited"],
    ["the client's own rate limit for an API", new RateLimitedError("bea: too many requests"), "rate_limited"],
    ["a script error", new ToolCallError("script_error", "SyntaxError"), "script_error"],
    ["anything else", new TypeError("x is undefined"), "internal"],
    ["a thrown string", "boom", "internal"],
  ])("%s", (_label, error, kind) => {
    expect(classifyError(error)).toBe(kind);
  });

  it("lets the wrapped error decide when a dispatcher wraps it", () => {
    expect(classifyError(wrapError("Error calling 'bea_gdp_national': bea: No data", new UpstreamError("bea: No data", 200)))).toBe("upstream_error");
    expect(classifyError(wrapError("Error calling 'x': boom", new TypeError("boom")))).toBe("internal");
  });

  it("falls back to the last failed upstream request when the error itself says nothing", () => {
    expect(classifyError(new Error("No records found"), [failed(404)])).toBe("upstream_error");
    expect(classifyError(new Error("No records found"), [failed(404), failed(503)])).toBe("upstream_unavailable");
    expect(classifyError(new Error("No records found"), [failed()])).toBe("upstream_unavailable");
  });

  it("survives a cause cycle", () => {
    const a = new Error("a");
    a.cause = a;
    expect(classifyError(a)).toBe("internal");
  });
});
