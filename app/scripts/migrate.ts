import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd());

async function main(): Promise<void> {
  const [{ pool }, { applyMigrations }] = await Promise.all([
    import("../src/lib/db"),
    import("../src/lib/postgres-migrations"),
  ]);
  try {
    const applied = await applyMigrations(pool);
    console.log(applied.length === 0 ? "Database schema is already current." : `Applied migration versions: ${applied.join(", ")}`);
  } catch (error) {
    console.error("Database migration failed.", error instanceof Error ? error.message : "Unknown error.");
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

void main();
