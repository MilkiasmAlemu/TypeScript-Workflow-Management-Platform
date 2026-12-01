import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd());

async function main(): Promise<void> {
  const [{ pool }, { inTransaction }] = await Promise.all([
    import("../src/lib/db"),
    import("../src/lib/postgres-migrations"),
  ]);
  const [
    { createSampleData },
    { loadWorkspaceData, persistWorkspaceData, readWorkspaceRevision, incrementWorkspaceRevision },
  ] = await Promise.all([
    import("../src/data/sample-data"),
    import("../src/lib/postgres-repository"),
  ]);

  try {
    await inTransaction(pool, async (client) => {
      const revision = await readWorkspaceRevision(client);
      const current = await loadWorkspaceData(client);
      if (
        current.requests.length > 0 ||
        current.staff.length > 0 ||
        current.requesters.length > 0 ||
        current.subcategories.length > 0
      ) {
        throw new Error("Sample seed refused: workspace contains existing application data.");
      }
      const sample = createSampleData();
      await persistWorkspaceData(client, sample);
      await incrementWorkspaceRevision(client, revision);
    });
    console.log("Synthetic sample data was seeded.");
  } catch (error) {
    console.error("Sample seed failed.", error instanceof Error ? error.message : "Unknown error.");
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

void main();
