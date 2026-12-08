/**
 * The migration runner (scripts/db-migrate.mjs) against a fake client.
 */

import { readdirSync } from "node:fs";
import { describe, it, expect } from "vitest";
import { migrate, pendingMigrations } from "../scripts/db-migrate.mjs";

const read = (file: string) => `-- ${file}`;

function fakeClient(applied: string[] = [], failOn?: string) {
  const statements: string[] = [];
  return {
    statements,
    query: async (sql: string, params?: unknown[]) => {
      statements.push(params ? `${sql} ${JSON.stringify(params)}` : sql);
      if (failOn && sql === failOn) throw new Error("syntax error");
      return { rows: sql.startsWith("SELECT version") ? applied.map(version => ({ version })) : [] };
    },
  };
}

describe("pendingMigrations", () => {
  it("returns numbered .sql files not yet applied, in order", () => {
    const files = ["002_b.sql", "001_a.sql", "README.md", "notes.sql", "003_c.sql"];
    expect(pendingMigrations(files, ["002_b"], read)).toEqual([
      { version: "001_a", sql: "-- 001_a.sql" },
      { version: "003_c", sql: "-- 003_c.sql" },
    ]);
  });

  it("finds this repository's migrations", () => {
    const files = readdirSync(new URL("../migrations/", import.meta.url));
    expect(pendingMigrations(files, [], read).map((m: { version: string }) => m.version)).toContain("001_tool_calls");
  });
});

describe("migrate", () => {
  it("applies each pending migration in a transaction and records it", async () => {
    const client = fakeClient(["001_a"]);
    await expect(migrate(client, ["001_a.sql", "002_b.sql"], read)).resolves.toEqual(["002_b"]);
    expect(client.statements.slice(2)).toEqual([
      "BEGIN",
      "-- 002_b.sql",
      'INSERT INTO schema_migrations (version) VALUES ($1) ["002_b"]',
      "COMMIT",
    ]);
  });

  it("rolls back and stops at a failing migration", async () => {
    const client = fakeClient([], "-- 001_a.sql");
    await expect(migrate(client, ["001_a.sql", "002_b.sql"], read)).rejects.toThrow("Migration 001_a failed: syntax error");
    expect(client.statements).toContain("ROLLBACK");
    expect(client.statements).not.toContain("-- 002_b.sql");
  });
});
