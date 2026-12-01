import { randomUUID } from "node:crypto";
import { pool } from "@/lib/db";
import { executeOperationCommand, type OperationCommand } from "@/lib/api-operations";
import { importBackup } from "@/lib/backup";
import { assertValidAppData } from "@/lib/validation";
import { inTransaction } from "@/lib/postgres-migrations";
import {
  incrementWorkspaceRevision,
  loadWorkspaceData,
  persistWorkspaceData,
  readWorkspaceRevision,
} from "@/lib/postgres-repository";
import type { AppData } from "@/types/domain";

export class RevisionConflictError extends Error {
  constructor() {
    super("Workspace revision is stale. Reload the workspace and retry.");
    this.name = "RevisionConflictError";
  }
}

export interface WorkspaceSnapshot {
  revision: number;
  data: AppData;
}

export async function getWorkspace(): Promise<WorkspaceSnapshot> {
  return inTransaction(pool, async (client) => ({
    revision: await readWorkspaceRevision(client),
    data: await loadWorkspaceData(client),
  }), { readOnly: true, isolation: "REPEATABLE READ" });
}

export async function runWorkspaceOperation(
  expectedRevision: number,
  command: OperationCommand,
): Promise<WorkspaceSnapshot> {
  return inTransaction(pool, async (client) => {
    const locked = await client.query<{ revision: string }>(
      "SELECT revision::text FROM workspace_state WHERE id = 'main' FOR UPDATE",
    );
    if (locked.rowCount !== 1) throw new Error("Workspace revision is not initialized.");
    const currentRevision = Number(locked.rows[0].revision);
    if (currentRevision !== expectedRevision) throw new RevisionConflictError();

    const current = await loadWorkspaceData(client);
    const data = executeOperationCommand(current, command, {
      now: () => new Date().toISOString(),
      createId: randomUUID,
    });
    assertValidAppData(data);
    await persistWorkspaceData(client, data);
    const revision = await incrementWorkspaceRevision(client, currentRevision);
    return { revision, data };
  });
}

export async function restoreWorkspaceBackup(
  expectedRevision: number,
  rawBackup: string,
): Promise<WorkspaceSnapshot> {
  const replacement = importBackup(rawBackup);
  return inTransaction(pool, async (client) => {
    const locked = await client.query<{ revision: string }>(
      "SELECT revision::text FROM workspace_state WHERE id = 'main' FOR UPDATE",
    );
    if (locked.rowCount !== 1) throw new Error("Workspace revision is not initialized.");
    const currentRevision = Number(locked.rows[0].revision);
    if (currentRevision !== expectedRevision) throw new RevisionConflictError();
    await persistWorkspaceData(client, replacement);
    const revision = await incrementWorkspaceRevision(client, currentRevision);
    return { revision, data: replacement };
  });
}
