import { assertValidAppData } from "@/lib/validation";
import { saveAppData, type StorageAdapter } from "@/lib/storage";
import type { AppData } from "@/types/domain";

export const BACKUP_FORMAT = "service-desk-backup";
export const BACKUP_VERSION = 1;

export interface BackupSummary {
  requests: number;
  archivedRequests: number;
  staff: number;
  requesters: number;
  categories: number;
  subcategories: number;
  activities: number;
}

interface BackupDocument {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: string;
  data: AppData;
}

export function exportBackup(
  data: AppData,
  now: () => string = () => new Date().toISOString(),
): string {
  assertValidAppData(data);
  const exportedAt = now();
  if (!Number.isFinite(Date.parse(exportedAt))) {
    throw new Error("Backup export timestamp is invalid.");
  }
  const document: BackupDocument = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt,
    data,
  };
  return JSON.stringify(document, null, 2);
}

export function importBackup(raw: string): AppData {
  let document: unknown;
  try {
    document = JSON.parse(raw);
  } catch {
    throw new Error("Backup file is not valid JSON.");
  }
  if (
    typeof document !== "object" ||
    document === null ||
    !("format" in document) ||
    document.format !== BACKUP_FORMAT ||
    !("version" in document) ||
    document.version !== BACKUP_VERSION ||
    !("data" in document)
  ) {
    throw new Error(`Backup file is incompatible. Expected version ${BACKUP_VERSION}.`);
  }
  if (
    "exportedAt" in document &&
    (typeof document.exportedAt !== "string" ||
      !Number.isFinite(Date.parse(document.exportedAt)))
  ) {
    throw new Error("Backup export timestamp is invalid.");
  }
  try {
    assertValidAppData(document.data);
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Unknown validation error.";
    throw new Error(`Backup data is invalid: ${detail}`);
  }
  return document.data;
}

export function summarizeBackup(data: AppData): BackupSummary {
  return {
    requests: data.requests.length,
    archivedRequests: data.requests.filter((request) => Boolean(request.archivedAt)).length,
    staff: data.staff.length,
    requesters: data.requesters.length,
    categories: data.categories.length,
    subcategories: data.subcategories.length,
    activities: data.requests.reduce((sum, request) => sum + request.activities.length, 0),
  };
}

export function restoreBackupData(data: AppData, storage: StorageAdapter): void {
  assertValidAppData(data);
  saveAppData(storage, data);
}
