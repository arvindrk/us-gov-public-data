/**
 * The public server's Postgres connection, shared by usage logging and
 * feedback. `pg` loads only when a database is configured.
 */

import { log } from "./logger.js";

export type Row = Record<string, unknown>;
export type Query = (sql: string, params: unknown[]) => Promise<{ rows: Row[] }>;

const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;
/** Postgres refuses NUL and lone UTF-16 surrogates in text and jsonb. */
const storable = (text: string) => text.replaceAll("\u0000", "\uFFFD").replace(LONE_SURROGATE, "\uFFFD");

/**
 * A value as a JSON parameter Postgres accepts as jsonb: characters it cannot
 * store, in strings and object keys, become U+FFFD.
 */
export function toJsonParameter(value: unknown): string {
  return JSON.stringify(value, (_key, item: unknown) => {
    if (typeof item === "string") return storable(item);
    if (item && typeof item === "object" && !Array.isArray(item) && Object.keys(item).some(key => storable(key) !== key)) {
      return Object.fromEntries(Object.entries(item).map(([key, entry]) => [storable(key), entry]));
    }
    return item;
  });
}

/** Postgres refused the data itself (SQLSTATE class 22 or 23): retrying the same rows fails the same way. */
export function isContentError(error: unknown): boolean {
  const code = (error as { code?: unknown } | undefined)?.code;
  return typeof code === "string" && /^2[23][0-9A-Z]{3}$/.test(code);
}

export interface Database {
  query: Query;
  close(): Promise<void>;
}

export async function connectDatabase(databaseUrl: string): Promise<Database> {
  const { default: pg } = await import("pg");
  const pool = new pg.Pool({ connectionString: databaseUrl, max: 2, idleTimeoutMillis: 30_000 });
  // An idle client losing its connection must not crash the server; the next query reconnects.
  pool.on("error", error => log.warn(`database: connection error: ${error.message}`));
  return {
    query: (sql, params) => pool.query(sql, params),
    close: () => pool.end(),
  };
}
