import assert from "node:assert/strict";
import test from "node:test";
import { createSampleData } from "@/data/sample-data";
import { ApiClientError, createApiClient } from "@/lib/api-client";
import { appStateReducer, initialAppState } from "@/lib/app-state";
import { resolveStorageMode } from "@/lib/storage-mode";

test("API client loads a validated snapshot and sends the current revision", async () => {
  const data = createSampleData();
  const seen: { url?: string; init?: RequestInit } = {};
  const client = createApiClient(async (input, init) => {
    seen.url = String(input);
    seen.init = init;
    return Response.json({ revision: 12, data });
  });

  const snapshot = await client.getWorkspace();
  assert.equal(snapshot.revision, 12);
  assert.deepEqual(snapshot.data, data);
  await client.runOperation(12, { type: "completeRequest", requestId: data.requests[0].id });
  assert.equal(seen.url, "/api/operations");
  assert.deepEqual(JSON.parse(String(seen.init?.body)), {
    expectedRevision: 12,
    command: { type: "completeRequest", requestId: data.requests[0].id },
  });
});

test("API client reports HTTP conflicts, network failures, and malformed snapshots", async () => {
  const conflictClient = createApiClient(async () =>
    Response.json({ error: "Workspace revision is stale." }, { status: 409 }));
  await assert.rejects(
    conflictClient.getWorkspace(),
    (error: unknown) => error instanceof ApiClientError && error.status === 409 && error.conflict,
  );

  const networkClient = createApiClient(async () => {
    throw new Error("offline");
  });
  await assert.rejects(networkClient.getWorkspace(), /Could not connect.*offline/);

  const malformedClient = createApiClient(async () => new Response("{", { status: 200 }));
  await assert.rejects(malformedClient.getWorkspace(), /malformed JSON/);

  const invalidSnapshot = createApiClient(async () =>
    Response.json({ revision: -1, data: {} }));
  await assert.rejects(invalidSnapshot.getWorkspace(), /invalid workspace snapshot/);
});

test("async workspace success updates data and revision; conflicts require explicit recovery", () => {
  const data = createSampleData();
  const loading = appStateReducer(initialAppState, {
    type: "hydrate",
    data,
    source: "database",
    revision: 3,
  });
  const pending = appStateReducer(loading, { type: "operationStarted" });
  const updatedData = { ...data, requests: data.requests.slice(1) };
  const success = appStateReducer(pending, {
    type: "operationSucceeded",
    data: updatedData,
    revision: 4,
  });
  assert.equal(success.data?.requests.length, data.requests.length - 1);
  assert.equal(success.revision, 4);
  assert.equal(success.pending, false);

  const stale = appStateReducer(pending, {
    type: "operationFailed",
    error: "Workspace revision is stale.",
    conflict: true,
  });
  assert.equal(stale.data, data);
  assert.equal(stale.revision, 3);
  assert.equal(stale.conflict, true);
});

test("storage mode is explicit and never silently falls back from configured database mode", () => {
  assert.equal(resolveStorageMode(undefined, true), "database");
  assert.equal(resolveStorageMode(undefined, false), "browser");
  assert.equal(resolveStorageMode("browser", true), "browser");
  assert.equal(resolveStorageMode("database", false), "database");
  assert.throws(() => resolveStorageMode("automatic", true), /APP_STORAGE_MODE/);
});
