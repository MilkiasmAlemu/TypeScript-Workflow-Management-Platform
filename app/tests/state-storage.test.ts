import assert from "node:assert/strict";
import test from "node:test";
import { createSampleData } from "@/data/sample-data";
import {
  appStateReducer,
  initialAppState,
} from "@/lib/app-state";
import {
  deserializeSnapshot,
  loadAppData,
  saveAppData,
  serializeSnapshot,
  STORAGE_KEY,
  STORAGE_VERSION,
  type StorageAdapter,
} from "@/lib/storage";
import { createRequest } from "@/lib/requests";

class MemoryStorage implements StorageAdapter {
  values = new Map<string, string>();
  failRead = false;
  failWrite = false;

  getItem(key: string): string | null {
    if (this.failRead) throw new Error("read denied");
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    if (this.failWrite) throw new Error("quota exceeded");
    this.values.set(key, value);
  }
}

test("versioned snapshots round-trip validated data and relationships", () => {
  const data = createSampleData();
  const serialized = serializeSnapshot(data);
  const snapshot = JSON.parse(serialized) as {
    version: number;
    data: typeof data;
  };
  assert.equal(snapshot.version, STORAGE_VERSION);
  const loaded = deserializeSnapshot(serialized);
  assert.deepEqual(loaded, data);
  assert.deepEqual(loaded.requests[2].assigneeIds, ["staff-302", "staff-303"]);
  assert.equal(loaded.requests[2].requesterId, "requester-203");
  assert.equal(loaded.requests[2].subcategoryId, "subcategory-wired-network");
});

test("loads saved snapshots and seeds samples only when no snapshot exists", () => {
  const storage = new MemoryStorage();
  const seed = loadAppData(storage);
  assert.equal(seed.kind, "sample");
  if (seed.kind !== "sample") return;
  assert.equal(seed.data.requests.length, 5);

  saveAppData(storage, seed.data);
  const loaded = loadAppData(storage);
  assert.equal(loaded.kind, "saved");
  if (loaded.kind !== "saved") return;
  assert.deepEqual(loaded.data, seed.data);
});

test("does not replace malformed, incompatible, invalid, or unreadable saved data", () => {
  const storage = new MemoryStorage();
  const damagedValues = [
    "{not json",
    JSON.stringify({ version: STORAGE_VERSION + 1, data: createSampleData() }),
    (() => {
      const data = createSampleData();
      data.requests[0].requesterId = "missing-requester";
      return JSON.stringify({ version: STORAGE_VERSION, data });
    })(),
  ];

  for (const damaged of damagedValues) {
    storage.values.set(STORAGE_KEY, damaged);
    const result = loadAppData(storage);
    assert.equal(result.kind, "error");
    assert.equal(storage.values.get(STORAGE_KEY), damaged);
  }

  storage.failRead = true;
  assert.equal(loadAppData(storage).kind, "error");
  assert.equal(storage.values.get(STORAGE_KEY), damagedValues[2]);
});

test("reports persistence failures and leaves previous snapshots intact", () => {
  const storage = new MemoryStorage();
  const original = "{preserve this value";
  storage.values.set(STORAGE_KEY, original);
  storage.failWrite = true;
  assert.throws(() => saveAppData(storage, createSampleData()), /quota exceeded/);
  assert.equal(storage.values.get(STORAGE_KEY), original);

  const blocked = loadAppData(
    new MemoryStorageWithReadFailure(),
  );
  assert.equal(blocked.kind, "error");
});

class MemoryStorageWithReadFailure implements StorageAdapter {
  getItem(): string | null {
    throw new Error("storage unavailable");
  }

  setItem(): void {
    throw new Error("storage unavailable");
  }
}

test("state operations apply existing domain functions and preserve prior state on failure", () => {
  const data = createSampleData();
  const hydrated = appStateReducer(initialAppState, {
    type: "hydrate",
    data,
    source: "sample",
  });
  let nextId = 0;
  const context = {
    now: () => "2026-10-13T10:00:00.000Z",
    createId: () => `state-test-${++nextId}`,
  };

  const created = appStateReducer(hydrated, {
    type: "operate",
    context,
    operation: (currentData, operationContext) =>
      createRequest(
        currentData,
        {
          title: "New state-managed request",
          description: "Created through the state operation interface.",
          requesterId: "requester-201",
          categoryId: "category-other",
        },
        operationContext,
      ),
  });
  assert.equal(created.data?.requests.length, data.requests.length + 1);
  assert.equal(created.operationError, null);

  const rejected = appStateReducer(created, {
    type: "operate",
    context,
    operation: () => {
      throw new Error("operation rejected");
    },
  });
  assert.equal(rejected.data, created.data);
  assert.equal(rejected.operationError, "operation rejected");
});

test("invalid saved data cannot transition state to ready", () => {
  const invalid = createSampleData();
  invalid.requests[0].assigneeIds.push("unknown-staff");
  const state = appStateReducer(initialAppState, {
    type: "hydrate",
    data: invalid,
    source: "saved",
  });
  assert.equal(state.hydration, "error");
  assert.equal(state.data, null);
  assert.match(state.hydrationError ?? "", /unknown staff member/i);
});
