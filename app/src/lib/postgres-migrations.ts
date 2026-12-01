import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import type { Pool, PoolClient } from "pg";

const MIGRATIONS_DIRECTORY = path.join(process.cwd(), "migrations");

export async function applyMigrations(pool: Pool): Promise<number[]> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(718461, 1)");
    await client.query(`
      CREATE TABLE IF NOT EXISTS workflow_schema_migrations (
        version integer PRIMARY KEY,
        name text NOT NULL,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    const appliedResult = await client.query<{ version: number }>(
      "SELECT version FROM workflow_schema_migrations ORDER BY version",
    );
    const applied = new Set(appliedResult.rows.map((row) => row.version));
    const filenames = (await readdir(MIGRATIONS_DIRECTORY))
      .filter((name) => /^\d+_[a-z0-9_]+\.sql$/.test(name))
      .sort();
    const newlyApplied: number[] = [];

    for (const filename of filenames) {
      const version = Number(filename.split("_", 1)[0]);
      if (applied.has(version)) continue;
      const sql = await readFile(path.join(MIGRATIONS_DIRECTORY, filename), "utf8");
      await client.query(sql);
      await client.query(
        "INSERT INTO workflow_schema_migrations (version, name) VALUES ($1, $2)",
        [version, filename],
      );
      newlyApplied.push(version);
    }
    await client.query("COMMIT");
    return newlyApplied;
  } catch (error) {
    await rollback(client);
    throw error;
  } finally {
    client.release();
  }
}

export async function inTransaction<T>(
  pool: Pool,
  run: (client: PoolClient) => Promise<T>,
  options: { readOnly?: boolean; isolation?: "READ COMMITTED" | "REPEATABLE READ" | "SERIALIZABLE" } = {},
): Promise<T> {
  const client = await pool.connect();
  try {
    const isolation = options.isolation ?? "READ COMMITTED";
    await client.query(`BEGIN ISOLATION LEVEL ${isolation}${options.readOnly ? " READ ONLY" : ""}`);
    const result = await run(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await rollback(client);
    throw error;
  } finally {
    client.release();
  }
}

async function rollback(client: PoolClient): Promise<void> {
  try {
    await client.query("ROLLBACK");
  } catch {
    // Keep the original transaction error.
  }
}
