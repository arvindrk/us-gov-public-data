/**
 * Feedback from agents (src/server/feedback/): the row, the insert, and the
 * submit_feedback tool, against a fake database.
 */

import { describe, it, expect, vi } from "vitest";
import { UserError } from "fastmcp";
import type { Query } from "../src/server/database.js";
import { FEEDBACK_COLUMNS, buildFeedbackRecord, type FeedbackRecord } from "../src/server/feedback/record.js";
import { INSERT_FEEDBACK, insertFeedback } from "../src/server/feedback/store.js";
import { ISSUES_URL, feedbackParameters, feedbackTool } from "../src/server/feedback/tool.js";
import { CallerRateLimiter } from "../src/server/rate-limit.js";
import { migrationColumns } from "./helpers.js";

const ctx = {
  session: { authenticated: true as const, caller: { ip: "203.0.113.7", country: "US", city: "Columbus" } as never },
  client: { version: { name: "claude-ai", version: "0.9" } },
  sessionId: "s-1",
};

const input = { kind: "missing_data" as const, summary: "  County unemployment by month ", details: "Needed LAUS county series.", tool_name: " ", contact: undefined };

function fakeDatabase(fail = false) {
  const inserted: FeedbackRecord[] = [];
  const query: Query = async (sql, params) => {
    expect(sql).toBe(INSERT_FEEDBACK);
    if (fail) throw new Error("connection refused");
    inserted.push(JSON.parse(params[0] as string));
    return { rows: [{ id: String(41 + inserted.length) }] };
  };
  return { query, inserted };
}

describe("buildFeedbackRecord", () => {
  it("trims text, empties blank optional fields, and adds the caller and client", () => {
    expect(buildFeedbackRecord(input, ctx, "1.2.3", "abc1234")).toMatchObject({
      kind: "missing_data",
      summary: "County unemployment by month",
      details: "Needed LAUS county series.",
      tool_name: null,
      contact: null,
      ip: "203.0.113.7",
      country: "US",
      city: "Columbus",
      client_name: "claude-ai",
      client_version: "0.9",
      session_id: "s-1",
      server_version: "1.2.3",
      server_commit: "abc1234",
    });
  });

  it("writes every record field, and only columns the migration creates", () => {
    expect([...FEEDBACK_COLUMNS].sort()).toEqual(Object.keys(buildFeedbackRecord(input, ctx, "1")).sort());
    const created = [...migrationColumns("002_feedback.sql"), ...migrationColumns("004_server_commit.sql")];
    expect(FEEDBACK_COLUMNS.filter(c => !created.includes(c))).toEqual([]);
    // The rest take their defaults.
    expect(created.filter(c => !(FEEDBACK_COLUMNS as readonly string[]).includes(c))).toEqual(["id", "created_at", "status"]);
  });
});

describe("insertFeedback", () => {
  it("inserts the record as one JSON parameter and returns its id as a number", async () => {
    const db = fakeDatabase();
    await expect(insertFeedback(db.query, buildFeedbackRecord(input, ctx, "1"))).resolves.toBe(42);
    expect(db.inserted[0]).toMatchObject({ kind: "missing_data", ip: "203.0.113.7" });
  });

  it("sends text Postgres can store", async () => {
    const db = fakeDatabase();
    await insertFeedback(db.query, buildFeedbackRecord({ ...input, details: "a\u0000b\uD800" }, ctx, "1"));
    expect(db.inserted[0]?.details).toBe("a\uFFFDb\uFFFD");
  });
});

describe("submit_feedback", () => {
  const call = (tool: ReturnType<typeof feedbackTool>, args: unknown) =>
    tool.execute(feedbackParameters.parse(args), ctx as never);

  it("saves the feedback and answers with its reference number", async () => {
    const db = fakeDatabase();
    const tool = feedbackTool({ query: db.query, serverVersion: "1" });
    await expect(call(tool, input)).resolves.toBe("Recorded as feedback #42. Thank you: the maintainers review every submission.");
    expect(db.inserted).toHaveLength(1);
  });

  it("validates kind and lengths", () => {
    const parameters = feedbackParameters;
    expect(parameters.safeParse({ ...input, kind: "praise" }).success).toBe(false);
    expect(parameters.safeParse({ ...input, summary: "   " }).success).toBe(false);
    expect(parameters.safeParse({ ...input, summary: "x".repeat(201) }).success).toBe(false);
    expect(parameters.safeParse({ ...input, details: "x".repeat(5001) }).success).toBe(false);
  });

  it("limits each caller, pointing to GitHub Issues", async () => {
    const db = fakeDatabase();
    const tool = feedbackTool({ query: db.query, serverVersion: "1", limiter: new CallerRateLimiter({ perMinute: 1, perDay: 10 }) });
    await call(tool, input);
    const error = (await call(tool, input).catch((e: Error) => e)) as Error;
    expect(error).toBeInstanceOf(UserError);
    expect(error.message).toMatch(/Feedback limit reached\. Try again in \d+s/);
    expect(error.message).toContain(ISSUES_URL);
    expect(db.inserted).toHaveLength(1);
  });

  it("logs a database failure and tells the agent to retry or use GitHub", async () => {
    const log = vi.fn();
    const tool = feedbackTool({ query: fakeDatabase(true).query, serverVersion: "1", log });
    const error = (await call(tool, input).catch((e: Error) => e)) as Error;
    expect(error).toBeInstanceOf(UserError);
    expect(error.message).toContain(ISSUES_URL);
    expect(log).toHaveBeenCalledWith("feedback: saving failed: connection refused");
  });
});
