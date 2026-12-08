/**
 * Where usage records go. Writing them must never slow down or fail a tool
 * call, so records are buffered in memory and written in batches; when the
 * database is unreachable they are retried, and once the buffer is full the
 * oldest are dropped (and counted) rather than growing without bound.
 */

import { TOOL_CALL_COLUMNS, type ToolCallRecord } from "./record.js";

export interface UsageSink {
  record(row: ToolCallRecord): void;
  /** Writes what is buffered and releases the connection. */
  close(): Promise<void>;
}

export type Query = (sql: string, params: unknown[]) => Promise<unknown>;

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
  log: message => console.error(message),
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
    private readonly release: () => Promise<void> = async () => {},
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
    await this.release();
  }

  private async writeBatch(): Promise<void> {
    if (!this.buffer.length) return;
    const batch = this.buffer.splice(0, this.options.batchSize);
    try {
      await this.query(INSERT_TOOL_CALLS, [JSON.stringify(batch)]);
    } catch (error) {
      this.options.log(`usage: writing ${batch.length} records failed, will retry: ${(error as Error).message}`);
      const room = this.options.maxBuffered - this.buffer.length;
      this.dropped += Math.max(0, batch.length - room);
      this.buffer.unshift(...batch.slice(0, Math.max(0, room)));
    }
  }
}

/** A sink writing to Postgres at `databaseUrl` (pg loads only when usage logging is on). */
export async function createPostgresUsageSink(databaseUrl: string, options: Partial<BufferOptions> = {}): Promise<UsageSink> {
  const { default: pg } = await import("pg");
  const pool = new pg.Pool({ connectionString: databaseUrl, max: 2, idleTimeoutMillis: 30_000 });
  // An idle client losing its connection must not crash the server; the next query reconnects.
  pool.on("error", error => (options.log ?? DEFAULT_BUFFER_OPTIONS.log)(`usage: database connection error: ${error.message}`));
  return new BufferedUsageSink((sql, params) => pool.query(sql, params), options, () => pool.end());
}
