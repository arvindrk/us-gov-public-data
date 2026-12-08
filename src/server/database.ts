/**
 * The public server's Postgres connection, shared by usage logging and
 * feedback. `pg` loads only when a database is configured.
 */

export type Row = Record<string, unknown>;
export type Query = (sql: string, params: unknown[]) => Promise<{ rows: Row[] }>;

export interface Database {
  query: Query;
  close(): Promise<void>;
}

export async function connectDatabase(databaseUrl: string, log: (message: string) => void = console.error): Promise<Database> {
  const { default: pg } = await import("pg");
  const pool = new pg.Pool({ connectionString: databaseUrl, max: 2, idleTimeoutMillis: 30_000 });
  // An idle client losing its connection must not crash the server; the next query reconnects.
  pool.on("error", error => log(`database: connection error: ${error.message}`));
  return {
    query: (sql, params) => pool.query(sql, params),
    close: () => pool.end(),
  };
}
