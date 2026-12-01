import assert from "node:assert/strict";
import test from "node:test";
import { createSampleData } from "@/data/sample-data";
import {
  BACKUP_FORMAT,
  BACKUP_VERSION,
  exportBackup,
  importBackup,
  restoreBackupData,
  summarizeBackup,
} from "@/lib/backup";
import { appStateReducer, initialAppState } from "@/lib/app-state";
import { STORAGE_KEY, type StorageAdapter } from "@/lib/storage";

class TestStorage implements StorageAdapter {
  values = new Map<string, string>();
  failWrites = false;

  getItem(key: string) {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string) {
    if (this.failWrites) throw new Error("storage write failed");
    this.values.set(key, value);
  }
}

test("versioned export/import round-trips complete request and activity data", () => {
  const data = createSampleData();
  data.requests[0].archivedAt = "2026-10-12T14:30:00.000Z";
  const raw = exportBackup(data, () => "2026-10-14T12:00:00.000Z");
  const document = JSON.parse(raw) as {
    format: string;
    version: number;
    exportedAt: string;
  };
  assert.equal(document.format, BACKUP_FORMAT);
  assert.equal(document.version, BACKUP_VERSION);
  assert.equal(document.exportedAt, "2026-10-14T12:00:00.000Z");
  assert.deepEqual(importBackup(raw), data);
  assert.deepEqual(summarizeBackup(data), {
    requests: 5,
    archivedRequests: 1,
    staff: 4,
    requesters: 5,
    categories: 5,
    subcategories: 5,
    activities: data.requests.reduce((sum, request) => sum + request.activities.length, 0),
  });
});

test("import rejects malformed, incompatible, and invalid relationship data", () => {
  assert.throws(() => importBackup("{"), /valid JSON/i);
  assert.throws(
    () => importBackup(JSON.stringify({ format: BACKUP_FORMAT, version: BACKUP_VERSION + 1 })),
    /incompatible/i,
  );
  const invalid = createSampleData();
  invalid.requests[0].requesterId = "missing-requester";
  assert.throws(
    () => importBackup(JSON.stringify({
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      exportedAt: "2026-10-14T12:00:00.000Z",
      data: invalid,
    })),
    /unknown requester/i,
  );
});

test("failed backup persistence and invalid state replacement preserve existing data", () => {
  const existing = createSampleData();
  const replacement = createSampleData();
  replacement.requests[0].title = "Replacement request";
  const storage = new TestStorage();
  storage.values.set(STORAGE_KEY, "existing-snapshot");
  storage.failWrites = true;
  assert.throws(() => restoreBackupData(replacement, storage), /storage write failed/i);
  assert.equal(storage.values.get(STORAGE_KEY), "existing-snapshot");

  const ready = appStateReducer(initialAppState, {
    type: "hydrate",
    data: existing,
    source: "sample",
  });
  const invalid = structuredClone(replacement);
  invalid.requests[0].requesterId = "missing";
  const failed = appStateReducer(ready, { type: "restoreData", data: invalid });
  assert.equal(failed.data, existing);
  assert.match(failed.operationError ?? "", /unknown requester/i);
});

test("successful restore persists data before state replacement", () => {
  const existing = createSampleData();
  const replacement = createSampleData();
  replacement.requests[0].title = "Backup replacement";
  const storage = new TestStorage();
  restoreBackupData(replacement, storage);
  assert.equal(storage.values.has(STORAGE_KEY), true);
  const ready = appStateReducer(initialAppState, {
    type: "hydrate",
    data: existing,
    source: "sample",
  });
  const restored = appStateReducer(ready, { type: "restoreData", data: replacement });
  assert.equal(restored.data?.requests[0].title, "Backup replacement");
  assert.equal(restored.operationError, null);
});
