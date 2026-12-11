/**
 * Where usage records go. Writing them must never slow down or fail a tool
 * call, so records are buffered in memory and written in batches; when the
 * database is unreachable they are retried, and once the buffer is full the
 * oldest are dropped (and counted) rather than growing without bound.
 */

import { isContentError, toJsonParameter, type Query } from "../database.js";
import { log } from "../logger.js";
import { TOOL_CALL_COLUMNS, type ToolCallRecord } from "./record.js";

export interface UsageSink {
  record(row: ToolCallRecord): void;
  /** Writes what is buffered. */
  close(): Promise<void>;
}

export interface BufferOptions {
  flushIntervalMs: number;
  batchSize: number;
  maxBuffered: number;
  log: (message: string) => void;
}

export const DEFAULT_BUFFER_OPTIONS: BufferOptions = {
  flushIntervalMs: 5_000,
  batchSize: 200,
  maxBuffered: 10_000,
  log: message => log.warn(message),
};

const columns = TOOL_CALL_COLUMNS.join(", ");

/** One statement per batch: the rows travel as a single JSON array parameter. */
export const INSERT_TOOL_CALLS =
  `INSERT INTO tool_calls (${columns}) SELECT ${columns} FROM jsonb_populate_recordset(NULL::tool_calls, $1::jsonb)`;

export class BufferedUsageSink implements UsageSink {
  private buffer: ToolCallRecord[] = [];
  private flushing: Promise<void> | null = null;
  private dropped = 0;
  private readonly timer: ReturnType<typeof setInterval>;
  private readonly options: BufferOptions;

  constructor(
    private readonly query: Query,
    options: Partial<BufferOptions> = {},
  ) {
    this.options = { ...DEFAULT_BUFFER_OPTIONS, ...options };
    this.timer = setInterval(() => void this.flush(), this.options.flushIntervalMs);
    this.timer.unref();
  }

  record(row: ToolCallRecord): void {
    this.buffer.push(row);
    if (this.buffer.length > this.options.maxBuffered) {
      this.dropped += this.buffer.length - this.options.maxBuffered;
      this.buffer.splice(0, this.buffer.length - this.options.maxBuffered);
    }
    if (this.buffer.length >= this.options.batchSize) void this.flush();
  }

  /** Writes one batch; concurrent calls share the write in progress. */
  flush(): Promise<void> {
    this.flushing ??= this.writeBatch().finally(() => { this.flushing = null; });
    return this.flushing;
  }

  async close(): Promise<void> {
    clearInterval(this.timer);
    await this.flushing;
    while (this.buffer.length) {
      const before = this.buffer.length;
      await this.flush();
      if (this.buffer.length >= before) break; // the database is unreachable: give up
    }
    if (this.dropped) this.options.log(`usage: dropped ${this.dropped} records while the database was unreachable`);
  }

  /**
   * Writes one batch. Rows the database refuses for their content are found
   * by halving the batch and dropped, so they can't block every later row.
   */
  private async writeBatch(): Promise<void> {
    if (!this.buffer.length) return;
    const pending = [this.buffer.splice(0, this.options.batchSize)];
    for (let rows = pending.shift(); rows; rows = pending.shift()) {
      try {
        await this.query(INSERT_TOOL_CALLS, [toJsonParameter(rows)]);
      } catch (error) {
        const { message } = error as Error;
        if (!isContentError(error)) {
          this.putBack([rows, ...pending].flat(), message);
          return;
        }
        if (rows.length === 1) this.options.log(`usage: dropped a record the database refused: ${message}`);
        else {
          const half = Math.ceil(rows.length / 2);
          pending.unshift(rows.slice(0, half), rows.slice(half));
        }
      }
    }
  }

  private putBack(rows: ToolCallRecord[], reason: string): void {
    this.options.log(`usage: writing ${rows.length} records failed, will retry: ${reason}`);
    const room = this.options.maxBuffered - this.buffer.length;
    this.dropped += Math.max(0, rows.length - room);
    this.buffer.unshift(...rows.slice(0, Math.max(0, room)));
  }
}
