import { readFile } from "node:fs/promises";
import path from "node:path";
import { spawn, type ChildProcess } from "node:child_process";
import type { APIRequestContext, Page } from "@playwright/test";

export const APP_URL = "http://127.0.0.1:4173";
export const BROWSER_URL = "http://127.0.0.1:4174";
export const RESTART_URL = "http://127.0.0.1:4175";

export interface WorkspaceSnapshot {
  revision: number;
  data: {
    requests: Array<{
      id: string;
      title: string;
      status: string;
      urgencyScore: number;
      createdAt: string;
      assigneeIds: string[];
      activities: Array<{ type: string; message: string; createdAt: string }>;
      [key: string]: unknown;
    }>;
    staff: Array<{ id: string; name: string; isActive: boolean }>;
    requesters: Array<{ id: string; name: string; isActive: boolean }>;
    categories: Array<{ id: string; name: string }>;
    subcategories: Array<{ id: string; name: string; parentCategoryId: string }>;
  };
}

export async function baselineBackup(): Promise<string> {
  return readFile(path.join(process.cwd(), ".e2e-test-backup.json"), "utf8");
}

export async function workspace(
  request: APIRequestContext,
): Promise<WorkspaceSnapshot> {
  const response = await request.get(`${APP_URL}/api/workspace`);
  if (!response.ok()) throw new Error(`Workspace request failed with HTTP ${response.status()}.`);
  return response.json() as Promise<WorkspaceSnapshot>;
}

export async function resetWorkspace(request: APIRequestContext): Promise<void> {
  const [snapshot, backup] = await Promise.all([
    workspace(request),
    baselineBackup(),
  ]);
  const response = await request.post(`${APP_URL}/api/backup/restore`, {
    data: { expectedRevision: snapshot.revision, backup },
  });
  if (!response.ok()) {
    throw new Error(`Could not reset isolated E2E workspace (HTTP ${response.status()}).`);
  }
}

export async function openWorkspace(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByRole("status").filter({ hasText: "PostgreSQL" }).waitFor();
  await page.getByRole("heading", { name: "Service requests" }).waitFor();
}

interface ManagedServer {
  stop: () => Promise<void>;
  output: () => string;
}

export async function startNextServer(
  port: number,
  schema: string,
  distDir: string,
  options: { readinessPath?: string } = {},
): Promise<ManagedServer> {
  if (!/^workflow_e2e_(?:[a-f0-9]{32}|missing_[a-f0-9]{12})$/.test(schema)) {
    throw new Error("Refusing to start a test server with an unexpected schema name.");
  }
  const executable = path.join(process.cwd(), "node_modules", "next", "dist", "bin", "next");
  const child = spawn(
    process.execPath,
    ["--no-deprecation", executable, "dev", "--hostname", "127.0.0.1", "--port", String(port)],
    {
      cwd: process.cwd(),
      env: {
        ...process.env,
        APP_STORAGE_MODE: "database",
        PGSCHEMA: schema,
        NEXT_DIST_DIR: distDir,
      },
      stdio: ["ignore", "ignore", "pipe"],
    },
  );
  let logs = "";
  child.stderr?.on("data", (chunk: Buffer) => {
    logs = `${logs}${chunk.toString()}`.slice(-8_000);
  });

  const baseURL = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 90_000;
  const readinessPath = options.readinessPath ?? "/api/workspace";
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      await stopChild(child);
      throw new Error(`Isolated Next.js server exited before readiness: ${safeServerOutput(logs)}`);
    }
    try {
      const response = await fetch(`${baseURL}${readinessPath}`, { signal: AbortSignal.timeout(1_500) });
      if (response.ok) {
        return { stop: () => stopChild(child), output: () => safeServerOutput(logs) };
      }
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
  }
  await stopChild(child);
  throw new Error(`Isolated Next.js server did not become ready: ${safeServerOutput(logs)}`);
}

function safeServerOutput(output: string): string {
  return output
    .replace(/(PGPASSWORD|password)\s*[=:]\s*[^ \r\n]+/gi, "$1=[redacted]")
    .slice(-2_000);
}

async function stopChild(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return;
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

export async function isolatedSchemaName(): Promise<string> {
  const marker = await readFile(path.join(process.cwd(), ".e2e-test-schema"), "utf8");
  const schema = marker.trim();
  if (!/^workflow_e2e_[a-f0-9]{32}$/.test(schema)) {
    throw new Error("E2E schema marker is malformed.");
  }
  return schema;
}
