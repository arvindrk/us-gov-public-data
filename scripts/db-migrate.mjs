/**
 * Applies the SQL files in migrations/ to DATABASE_URL, in file name order,
 * each once and inside a transaction. Applied versions are recorded in
 * schema_migrations, so running it again only applies new files.
 *
 * Usage: npm run db:migrate
 */

import { readdirSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const MIGRATIONS_DIR = new URL("../migrations/", import.meta.url);

/** Migration files not yet applied, in order: [{ version, sql }]. */
export function pendingMigrations(files, applied, read) {
  const done = new Set(applied);
  return files
    .filter(f => /^\d+_[\w-]+\.sql$/.test(f))
    .sort()
    .map(f => ({ version: f.replace(/\.sql$/, ""), file: f }))
    .filter(m => !done.has(m.version))
    .map(m => ({ version: m.version, sql: read(m.file) }));
}

/** Applies pending migrations with `client` (a connected pg Client); returns the versions applied. */
export async function migrate(client, files, read) {
  await client.query("CREATE TABLE IF NOT EXISTS schema_migrations (version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())");
  const { rows } = await client.query("SELECT version FROM schema_migrations");
  const pending = pendingMigrations(files, rows.map(r => r.version), read);
  for (const { version, sql } of pending) {
    await client.query("BEGIN");
    try {
      await client.query(sql);
      await client.query("INSERT INTO schema_migrations (version) VALUES ($1)", [version]);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw new Error(`Migration ${version} failed: ${error.message}`);
    }
  }
  return pending.map(m => m.version);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await import("dotenv/config");
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    console.error("DATABASE_URL is not set.");
    process.exit(1);
  }
  const { default: pg } = await import("pg");
  const client = new pg.Client({ connectionString: url });
  try {
    await client.connect();
    const applied = await migrate(client, readdirSync(MIGRATIONS_DIR), f => readFileSync(new URL(f, MIGRATIONS_DIR), "utf8"));
    console.log(applied.length ? `Applied: ${applied.join(", ")}` : "Up to date.");
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    await client.end();
  }
}
