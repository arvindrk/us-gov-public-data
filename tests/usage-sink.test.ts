/**
 * Buffered usage writes (src/server/usage/sink.ts) against a fake database.
 */

import { describe, it, expect, vi } from "vitest";
import { BufferedUsageSink, INSERT_TOOL_CALLS, type Query } from "../src/server/usage/sink.js";
import type { ToolCallRecord } from "../src/server/usage/record.js";

const row = (tool_name: string) => ({ tool_name }) as ToolCallRecord;

function fakeDatabase() {
  const batches: string[][] = [];
  let failures = 0;
  const query: Query = async (sql, params) => {
    expect(sql).toBe(INSERT_TOOL_CALLS);
    if (failures > 0) {
      failures--;
      throw new Error("connection refused");
    }
    batches.push((JSON.parse(params[0] as string) as ToolCallRecord[]).map(r => r.tool_name));
  };
  return { query, batches, failNext: (n: number) => { failures = n; } };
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

  it("writes everything buffered on close, in batches, then releases the connection", async () => {
    const db = fakeDatabase();
    const release = vi.fn(async () => {});
    const sink = new BufferedUsageSink(db.query, { ...quiet, batchSize: 2 }, release);
    for (const t of ["a", "b", "c"]) sink.record(row(t));
    await sink.close();
    expect(db.batches.flat()).toEqual(["a", "b", "c"]);
    expect(release).toHaveBeenCalledOnce();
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
