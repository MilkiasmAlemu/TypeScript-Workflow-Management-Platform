import { readFile, rm } from "node:fs/promises";
import path from "node:path";
import { loadEnvConfig } from "@next/env";
import { Pool } from "pg";

loadEnvConfig(process.cwd());

export default async function globalTeardown(): Promise<void> {
  const expectedRunId = process.env.E2E_RUN_ID;
  const ownerPath = path.join(process.cwd(), ".e2e-test-owner");
  const schemaPath = path.join(process.cwd(), ".e2e-test-schema");
  const backupPath = path.join(process.cwd(), ".e2e-test-backup.json");
  if (!expectedRunId) return;

  const [owner, schema] = await Promise.all([
    readFile(ownerPath, "utf8").catch(() => ""),
    readFile(schemaPath, "utf8").catch(() => ""),
  ]);
  const [ownerRunId, ownerSchema] = owner.trim().split("\n");
  const schemaName = schema.trim();
  if (
    ownerRunId !== expectedRunId ||
    !ownerSchema ||
    !/^workflow_e2e_[a-f0-9]{32}$/.test(ownerSchema) ||
    (schemaName !== "" && ownerSchema !== schemaName)
  ) {
    return;
  }
  const ownedSchema = ownerSchema;

  const host = process.env.PGHOST;
  if (!host || !new Set(["127.0.0.1", "localhost", "::1"]).has(host)) {
    throw new Error("E2E cleanup refused a non-loopback PostgreSQL host.");
  }
  const pool = new Pool({
    host,
    port: process.env.PGPORT ? Number(process.env.PGPORT) : undefined,
    database: process.env.PGDATABASE,
    user: process.env.PGUSER,
    password: process.env.PGPASSWORD,
    connectionTimeoutMillis: 5_000,
  });
  try {
    const result = await pool.query<{ schema_name: string }>(
      "SELECT schema_name FROM information_schema.schemata WHERE schema_name = $1",
      [ownedSchema],
    );
    if (result.rowCount === 1) {
      await pool.query(`DROP SCHEMA "${ownedSchema}" CASCADE`);
    }
  } catch {
    throw new Error("E2E schema cleanup failed; no other schema was targeted.");
  } finally {
    await pool.end();
  }

  if ((await readFile(ownerPath, "utf8").catch(() => "")) === `${expectedRunId}\n${ownedSchema}\n`) {
    await rm(ownerPath, { force: true });
    if ((await readFile(schemaPath, "utf8").catch(() => "")) === `${ownedSchema}\n`) {
      await rm(schemaPath, { force: true });
    }
    await rm(backupPath, { force: true }).catch(() => undefined);
  }
}
