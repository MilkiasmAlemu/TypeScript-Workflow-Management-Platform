import { assertValidAppData } from "@/lib/validation";
import { importBackup } from "@/lib/backup";
import type { OperationCommand } from "@/lib/api-operations";
import type { AppData } from "@/types/domain";

export interface WorkspaceSnapshot {
  revision: number;
  data: AppData;
}

export class ApiClientError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
    readonly conflict = status === 409,
  ) {
    super(message);
    this.name = "ApiClientError";
  }
}

export interface WorkflowApiClient {
  getWorkspace(): Promise<WorkspaceSnapshot>;
  runOperation(
    expectedRevision: number,
    command: OperationCommand,
  ): Promise<WorkspaceSnapshot>;
  getBackup(): Promise<string>;
  restoreBackup(
    expectedRevision: number,
    backup: string,
  ): Promise<WorkspaceSnapshot>;
}

type Fetcher = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

export function createApiClient(fetcher: Fetcher = fetch): WorkflowApiClient {
  async function jsonRequest(
    path: string,
    init?: RequestInit,
  ): Promise<unknown> {
    let response: Response;
    try {
      response = await fetcher(path, {
        cache: "no-store",
        ...init,
        headers: {
          ...(init?.body === undefined ? {} : { "Content-Type": "application/json" }),
          ...init?.headers,
        },
      });
    } catch (error) {
      throw new ApiClientError(
        error instanceof Error ? `Could not connect to the database API: ${error.message}` : "Could not connect to the database API.",
        null,
      );
    }

    const raw = await response.text();
    let payload: unknown;
    try {
      payload = JSON.parse(raw);
    } catch {
      if (!response.ok) {
        throw new ApiClientError(`The API request failed with HTTP ${response.status}.`, response.status);
      }
      throw new ApiClientError("The API returned malformed JSON.", response.status);
    }
    if (!response.ok) {
      const error =
        typeof payload === "object" &&
        payload !== null &&
        "error" in payload &&
        typeof payload.error === "string"
          ? payload.error
          : `The API request failed with HTTP ${response.status}.`;
      throw new ApiClientError(error, response.status);
    }
    return payload;
  }

  function snapshot(value: unknown): WorkspaceSnapshot {
    if (
      typeof value !== "object" ||
      value === null ||
      !("revision" in value) ||
      !Number.isSafeInteger(value.revision) ||
      (value.revision as number) < 0 ||
      !("data" in value)
    ) {
      throw new ApiClientError("The API returned an invalid workspace snapshot.", null);
    }
    try {
      assertValidAppData(value.data);
    } catch {
      throw new ApiClientError("The API returned invalid workspace data.", null);
    }
    return { revision: value.revision as number, data: value.data };
  }

  return {
    async getWorkspace() {
      return snapshot(await jsonRequest("/api/workspace"));
    },
    async runOperation(expectedRevision, command) {
      return snapshot(await jsonRequest("/api/operations", {
        method: "POST",
        body: JSON.stringify({ expectedRevision, command }),
      }));
    },
    async getBackup() {
      const raw = await jsonRequest("/api/backup");
      try {
        importBackup(JSON.stringify(raw));
      } catch {
        throw new ApiClientError("The API returned an invalid backup document.", null);
      }
      return JSON.stringify(raw, null, 2);
    },
    async restoreBackup(expectedRevision, backup) {
      return snapshot(await jsonRequest("/api/backup/restore", {
        method: "POST",
        body: JSON.stringify({ expectedRevision, backup }),
      }));
    },
  };
}
