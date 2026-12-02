import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { spawn, type ChildProcess } from "node:child_process";
import { loadEnvConfig } from "@next/env";
import { Pool } from "pg";

loadEnvConfig(process.cwd());

const loopbackHosts = new Set(["127.0.0.1", "localhost", "::1"]);
const host = process.env.PGHOST;
const database = process.env.PGDATABASE;
const user = process.env.PGUSER;
const port = process.env.PGPORT ? Number(process.env.PGPORT) : 5432;
const serverPort = 4173;
const schema = `workflow_e2e_${randomUUID().replaceAll("-", "")}`;
const schemaMarker = path.join(process.cwd(), ".e2e-test-schema");
const backupPath = path.join(process.cwd(), ".e2e-test-backup.json");
const ownerMarker = path.join(process.cwd(), ".e2e-test-owner");
const schemaPattern = /^workflow_e2e_[a-f0-9]{32}$/;
const runId = process.env.E2E_RUN_ID;

if (
  !host ||
  !loopbackHosts.has(host) ||
  !database ||
  !user ||
  !Number.isInteger(port) ||
  port < 1 ||
  port > 65_535 ||
  !schemaPattern.test(schema)
) {
  console.error("E2E database setup refused: valid loopback PostgreSQL configuration is required.");
  process.exit(1);
}

let adminPool: Pool | undefined;
let workspacePool: Pool | undefined;
let application: ChildProcess | undefined;
let schemaCreated = false;
let schemaMarkerCreated = false;
let backupCreated = false;
let ownerMarkerCreated = false;
let cleaning = false;

async function cleanup(): Promise<void> {
  if (cleaning) return;
  cleaning = true;

  if (application && application.exitCode === null) {
    const child = application;
    child.kill("SIGTERM");
    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        child.kill("SIGKILL");
        resolve();
      }, 8_000);
      child.once("exit", () => {
        clearTimeout(timer);
        resolve();
      });
    });
  }
  await workspacePool?.end().catch(() => undefined);
  if (schemaCreated && adminPool && schemaPattern.test(schema)) {
    await adminPool.query(`DROP SCHEMA "${schema}" CASCADE`).catch(() => {
      console.error("E2E schema cleanup failed; inspect only the generated test schema.");
    });
  }
  await adminPool?.end().catch(() => undefined);

  if (schemaMarkerCreated && existsSync(schemaMarker)) {
    const { readFile } = await import("node:fs/promises");
    if ((await readFile(schemaMarker, "utf8").catch(() => "")) === `${schema}\n`) {
      await rm(schemaMarker, { force: true });
    }
  }
  if (backupCreated) await rm(backupPath, { force: true }).catch(() => undefined);
  if (ownerMarkerCreated) await rm(ownerMarker, { force: true }).catch(() => undefined);
}

async function main(): Promise<void> {
  if (
    !runId ||
    !/^[a-f0-9-]{36}$/.test(runId) ||
    existsSync(schemaMarker) ||
    existsSync(backupPath) ||
    existsSync(ownerMarker)
  ) {
    throw new Error("An E2E state file already exists; refusing to overwrite it.");
  }
  adminPool = new Pool({
    host,
    port,
    database,
    user,
    password: process.env.PGPASSWORD,
    connectionTimeoutMillis: 5_000,
  });

  const existing = await adminPool.query<{ schema_name: string }>(
    "SELECT schema_name FROM information_schema.schemata WHERE schema_name = $1",
    [schema],
  );
  if (existing.rowCount !== 0) {
    throw new Error("Generated E2E schema unexpectedly already exists.");
  }
  await adminPool.query(`CREATE SCHEMA "${schema}"`);
  schemaCreated = true;
  await writeFile(ownerMarker, `${runId}\n${schema}\n`, { flag: "wx", mode: 0o600 });
  ownerMarkerCreated = true;
  await writeFile(schemaMarker, `${schema}\n`, { flag: "wx", mode: 0o600 });
  schemaMarkerCreated = true;
  process.env.PGSCHEMA = schema;
  process.env.APP_STORAGE_MODE = "database";
  process.env.NEXT_DIST_DIR = ".next-e2e-database";

  const [{ pool }, { applyMigrations, inTransaction }, { createSampleData }, repository, backup] =
    await Promise.all([
      import("../src/lib/db"),
      import("../src/lib/postgres-migrations"),
      import("../src/data/sample-data"),
      import("../src/lib/postgres-repository"),
      import("../src/lib/backup"),
    ]);
  workspacePool = pool;
  await applyMigrations(pool);

  const sample = createSampleData();
  await inTransaction(pool, async (client) => {
    const current = await repository.loadWorkspaceData(client);
    if (
      current.requests.length !== 0 ||
      current.staff.length !== 0 ||
      current.requesters.length !== 0 ||
      current.subcategories.length !== 0
    ) {
      throw new Error("Generated E2E workspace was not empty after migration.");
    }
    await repository.persistWorkspaceData(client, sample);
    await repository.incrementWorkspaceRevision(client, 0);
  });

  await writeFile(backupPath, backup.exportBackup(sample), { flag: "wx", mode: 0o600 });
  backupCreated = true;

  const executable = path.join(process.cwd(), "node_modules", "next", "dist", "bin", "next");
  application = spawn(
    process.execPath,
    ["--no-deprecation", executable, "dev", "--hostname", "127.0.0.1", "--port", String(serverPort)],
    { stdio: "inherit", env: process.env },
  );
  application.once("error", () => {
    console.error("E2E Next.js server could not be started.");
    void cleanup().finally(() => process.exit(1));
  });
  application.once("exit", (code) => {
    if (!cleaning) {
      process.exitCode = code ?? 1;
      void cleanup();
    }
  });

  await new Promise<void>((resolve) => {
    process.once("SIGINT", () => void cleanup().finally(resolve));
    process.once("SIGTERM", () => void cleanup().finally(resolve));
  });
}

void main().catch(async () => {
  console.error("E2E database setup failed; database credentials and connection details were withheld.");
  await cleanup();
  process.exitCode = 1;
});
