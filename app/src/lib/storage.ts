import { createSampleData } from "@/data/sample-data";
import { assertValidAppData } from "@/lib/validation";
import type { AppData } from "@/types/domain";

export const STORAGE_KEY = "service-desk.app-data";
export const STORAGE_VERSION = 1;

export interface StorageAdapter {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export type StorageLoadResult =
  | { kind: "sample"; data: AppData }
  | { kind: "saved"; data: AppData }
  | { kind: "error"; error: string };

interface StorageSnapshot {
  version: number;
  data: AppData;
}

export function serializeSnapshot(data: AppData): string {
  assertValidAppData(data);
  const snapshot: StorageSnapshot = { version: STORAGE_VERSION, data };
  return JSON.stringify(snapshot);
}

export function deserializeSnapshot(raw: string): AppData {
  let snapshot: unknown;
  try {
    snapshot = JSON.parse(raw);
  } catch {
    throw new Error("Saved application data is not valid JSON.");
  }

  if (
    typeof snapshot !== "object" ||
    snapshot === null ||
    !("version" in snapshot) ||
    snapshot.version !== STORAGE_VERSION ||
    !("data" in snapshot)
  ) {
    throw new Error(
      `Saved application data has an unsupported format. Expected version ${STORAGE_VERSION}.`,
    );
  }

  try {
    assertValidAppData(snapshot.data);
  } catch (error) {
    const detail =
      error instanceof Error ? error.message : "Unknown validation error.";
    throw new Error(`Saved application data is invalid: ${detail}`);
  }

  return snapshot.data;
}

export function loadAppData(storage: StorageAdapter): StorageLoadResult {
  let saved: string | null;
  try {
    saved = storage.getItem(STORAGE_KEY);
  } catch (error) {
    return {
      kind: "error",
      error: `Could not read saved application data: ${errorMessage(error)}`,
    };
  }

  if (saved === null) {
    return { kind: "sample", data: createSampleData() };
  }

  try {
    return { kind: "saved", data: deserializeSnapshot(saved) };
  } catch (error) {
    return {
      kind: "error",
      error: errorMessage(error),
    };
  }
}

export function saveAppData(
  storage: StorageAdapter,
  data: AppData,
): void {
  const snapshot = serializeSnapshot(data);
  try {
    storage.setItem(STORAGE_KEY, snapshot);
  } catch (error) {
    throw new Error(
      `Could not save application data: ${errorMessage(error)}`,
    );
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Unknown storage error.";
}
