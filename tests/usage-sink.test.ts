/**
 * Buffered usage writes (src/server/usage/sink.ts) against a fake database.
 */

import { describe, it, expect, vi } from "vitest";
import type { Query } from "../src/server/database.js";
import { BufferedUsageSink, INSERT_TOOL_CALLS } from "../src/server/usage/sink.js";
import type { ToolCallRecord } from "../src/server/usage/record.js";

const row = (tool_name: string) => ({ tool_name }) as ToolCallRecord;

/** Refuses, as Postgres does for a value it cannot store, any batch holding a row named "bad". */
function fakeDatabase() {
  const batches: string[][] = [];
  let failures = 0;
  let calls = 0;
  const failingCalls = new Set<number>();
  const query: Query = async (sql, params) => {
    expect(sql).toBe(INSERT_TOOL_CALLS);
    calls++;
    if (failures > 0 || failingCalls.has(calls)) {
      failures = Math.max(0, failures - 1);
      throw new Error("connection refused");
    }
    const names = (JSON.parse(params[0] as string) as ToolCallRecord[]).map(r => r.tool_name ?? "");
    if (names.includes("bad")) throw Object.assign(new Error("invalid input syntax for type inet"), { code: "22P02" });
    batches.push(names);
    return { rows: [] };
  };
  return {
    query,
    batches,
    failNext: (n: number) => { failures = n; },
    /** The connection fails on the nth query from now. */
    failQuery: (n: number) => { failingCalls.add(calls + n); },
  };
}

const quiet = { flushIntervalMs: 60_000, log: () => {} };

describe("BufferedUsageSink", () => {
  it("inserts a batch as one JSON parameter once the batch size is reached", async () => {
    const db = fakeDatabase();
    const sink = new BufferedUsageSink(db.query, { ...quiet, batchSize: 2 });
    sink.record(row("a"));
    expect(db.batches).toEqual([]);
    sink.record(row("b"));
    await sink.flush();
    expect(db.batches).toEqual([["a", "b"]]);
    await sink.close();
  });

  it("writes everything buffered on close, in batches", async () => {
    const db = fakeDatabase();
    const sink = new BufferedUsageSink(db.query, { ...quiet, batchSize: 2 });
    for (const t of ["a", "b", "c"]) sink.record(row(t));
    await sink.close();
    expect(db.batches).toEqual([["a", "b"], ["c"]]);
  });

  it("retries a failed batch on the next flush, keeping order", async () => {
    const db = fakeDatabase();
    const log = vi.fn();
    const sink = new BufferedUsageSink(db.query, { ...quiet, batchSize: 10, log });
    sink.record(row("a"));
    db.failNext(1);
    await sink.flush();
    sink.record(row("b"));
    await sink.flush();
    expect(db.batches).toEqual([["a", "b"]]);
    expect(log).toHaveBeenCalledWith(expect.stringMatching(/failed, will retry: connection refused/));
    await sink.close();
  });

  it("sends text Postgres can store", async () => {
    const db = fakeDatabase();
    const sink = new BufferedUsageSink(db.query, quiet);
    sink.record(row("a\u0000"));
    await sink.close();
    expect(db.batches).toEqual([["a\uFFFD"]]);
  });

  it("drops only the rows Postgres refuses for their content, and keeps writing", async () => {
    const db = fakeDatabase();
    const log = vi.fn();
    const sink = new BufferedUsageSink(db.query, { ...quiet, batchSize: 10, log });
    for (const t of ["a", "bad", "b", "c"]) sink.record(row(t));
    await sink.flush();
    sink.record(row("d"));
    await sink.flush();
    expect(db.batches).toEqual([["a"], ["b", "c"], ["d"]]);
    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith("usage: dropped a record the database refused: invalid input syntax for type inet");
    await sink.close();
  });

  it("puts back every unwritten row, in order, when the connection fails while splitting", async () => {
    const db = fakeDatabase();
    const sink = new BufferedUsageSink(db.query, { ...quiet, batchSize: 10 });
    for (const t of ["a", "bad", "b", "c"]) sink.record(row(t));
    db.failQuery(2); // the whole batch is refused, then the connection drops on its first half
    await sink.flush();
    expect(db.batches).toEqual([]);
    await sink.flush();
    expect(db.batches).toEqual([["a"], ["b", "c"]]);
    await sink.close();
  });

  it("drops the oldest records once the buffer is full, and reports how many", async () => {
    const db = fakeDatabase();
    const log = vi.fn();
    const sink = new BufferedUsageSink(db.query, { ...quiet, batchSize: 100, maxBuffered: 2, log });
    for (const t of ["a", "b", "c", "d"]) sink.record(row(t));
    await sink.close();
    expect(db.batches).toEqual([["c", "d"]]);
    expect(log).toHaveBeenCalledWith("usage: dropped 2 records while the database was unreachable");
  });

  it("gives up on close when the database stays unreachable", async () => {
    const db = fakeDatabase();
    const sink = new BufferedUsageSink(db.query, { ...quiet, batchSize: 10 });
    sink.record(row("a"));
    db.failNext(100);
    await expect(sink.close()).resolves.toBeUndefined();
    expect(db.batches).toEqual([]);
  });

  it("flushes on its timer", async () => {
    vi.useFakeTimers();
    try {
      const db = fakeDatabase();
      const sink = new BufferedUsageSink(db.query, { flushIntervalMs: 1000, log: () => {} });
      sink.record(row("a"));
      await vi.advanceTimersByTimeAsync(1000);
      expect(db.batches).toEqual([["a"]]);
      await sink.close();
    } finally {
      vi.useRealTimers();
    }
  });
});
