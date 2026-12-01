import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test, { after, before } from "node:test";
import { loadEnvConfig } from "@next/env";
import type { Pool } from "pg";
const schema = `workflow_test_${randomUUID().replaceAll("-", "")}`;
let adminPool: Pool;
let testPool: Pool;
let schemaCreated = false;
let service!: typeof import("@/lib/workspace-service");
let repository!: typeof import("@/lib/postgres-repository");
let migrationTools!: typeof import("@/lib/postgres-migrations");
let operationTools!: typeof import("@/lib/api-operations");
let backupTools!: typeof import("@/lib/backup");
let sampleData!: typeof import("@/data/sample-data");
let migrations!: typeof import("@/lib/postgres-migrations");

before(async () => {
  loadEnvConfig(process.cwd());
  const { Pool: PgPool } = await import("pg");
  const connection = {
    host: process.env.PGHOST,
    port: process.env.PGPORT ? Number(process.env.PGPORT) : undefined,
    database: process.env.PGDATABASE,
    user: process.env.PGUSER,
    password: process.env.PGPASSWORD,
    connectionTimeoutMillis: 5_000,
  };
  if (!connection.database || !connection.user) {
    throw new Error("PGDATABASE and PGUSER must be configured for PostgreSQL integration tests.");
  }
  adminPool = new PgPool(connection);
  await adminPool.query(`CREATE SCHEMA "${schema}"`);
  schemaCreated = true;
  process.env.PGSCHEMA = schema;
  const [{ pool }, migrationModule] = await Promise.all([
    import("@/lib/db"),
    import("@/lib/postgres-migrations"),
  ]);
  testPool = pool;
  await migrationModule.applyMigrations(testPool);
  service = await import("@/lib/workspace-service");
  repository = await import("@/lib/postgres-repository");
  migrationTools = await import("@/lib/postgres-migrations");
  operationTools = await import("@/lib/api-operations");
  backupTools = await import("@/lib/backup");
  sampleData = await import("@/data/sample-data");
  migrations = migrationModule;
});

after(async () => {
  if (testPool) await testPool.end();
  if (schemaCreated) await adminPool.query(`DROP SCHEMA "${schema}" CASCADE`);
  if (adminPool) await adminPool.end();
});

test("migration is repeatable and starts with permanent categories", async () => {
  assert.deepEqual(await migrations.applyMigrations(testPool), []);
  const snapshot = await service.getWorkspace();
  assert.equal(snapshot.revision, 0);
  assert.equal(snapshot.data.categories.length, 5);
  assert.equal(snapshot.data.requests.length, 0);
});

test("PostgreSQL round-trip preserves relationships, decimals, and ordered history", async () => {
  const data = sampleData.createSampleData();
  const result = await migrationTools.inTransaction(testPool, async (client) => {
    await repository.persistWorkspaceData(client, data);
    await repository.incrementWorkspaceRevision(client, 0);
    return repository.loadWorkspaceData(client);
  });
  assert.equal(result.requests.length, data.requests.length);
  const multiAssigned = data.requests.find((request) => request.assigneeIds.length > 1);
  assert.ok(multiAssigned);
  const mapped = result.requests.find((request) => request.id === multiAssigned.id);
  assert.deepEqual(mapped?.assigneeIds, multiAssigned.assigneeIds);
  assert.deepEqual(mapped?.activities.map((activity) => activity.id), multiAssigned.activities.map((activity) => activity.id));
  assert.equal(mapped?.urgencyScore, multiAssigned.urgencyScore);
});

test("operations persist creation, editing, assignment ordering, completion and reopening activity", async () => {
  const current = await service.getWorkspace();
  const { data: created, revision: createdRevision } = await service.runWorkspaceOperation(
    current.revision,
    operationTools.validateOperationCommand({
      type: "createRequest",
      input: {
        title: "PostgreSQL integration request",
        description: "Verify transactional persistence",
        requesterId: current.data.requesters[0].id,
        categoryId: "category-hardware",
        urgencyScore: 72.125,
      },
    }),
  );
  const request = created.requests.find((item) => item.title === "PostgreSQL integration request");
  assert.ok(request);
  assert.equal(request.urgencyScore, 72.125);

  let state = await service.runWorkspaceOperation(
    createdRevision,
    operationTools.validateOperationCommand({
      type: "editRequest",
      requestId: request.id,
      input: { title: "PostgreSQL integration request updated" },
    }),
  );
  const twoStaff = created.staff.slice(0, 2);
  state = await service.runWorkspaceOperation(
    state.revision,
    operationTools.validateOperationCommand({
      type: "assignStaff",
      requestId: request.id,
      staffId: twoStaff[0].id,
    }),
  );
  state = await service.runWorkspaceOperation(
    state.revision,
    operationTools.validateOperationCommand({
      type: "assignStaff",
      requestId: request.id,
      staffId: twoStaff[1].id,
    }),
  );
  const ordered = state.data.requests.find((item) => item.id === request.id);
  assert.deepEqual(ordered?.assigneeIds, [twoStaff[0].id, twoStaff[1].id]);

  state = await service.runWorkspaceOperation(
    state.revision,
    operationTools.validateOperationCommand({
      type: "transitionRequest",
      requestId: request.id,
      status: "In Progress",
    }),
  );
  state = await service.runWorkspaceOperation(
    state.revision,
    operationTools.validateOperationCommand({ type: "completeRequest", requestId: request.id }),
  );
  state = await service.runWorkspaceOperation(
    state.revision,
    operationTools.validateOperationCommand({
      type: "reopenRequest",
      requestId: request.id,
      reason: "Additional verification required",
    }),
  );
  const reopened = state.data.requests.find((item) => item.id === request.id);
  assert.equal(reopened?.status, "In Progress");
  assert.equal(reopened?.activities.filter((activity) => activity.type === "reopened").length, 1);
  assert.ok(reopened?.activities.some((activity) => activity.message.includes("Additional verification required")));
});

test("invalid references leave persisted workspace unchanged", async () => {
  const before = await service.getWorkspace();
  await assert.rejects(
    service.runWorkspaceOperation(
      before.revision,
      operationTools.validateOperationCommand({
        type: "createRequest",
        input: {
          title: "Invalid",
          description: "No such requester",
          requesterId: "missing-requester",
          categoryId: "category-hardware",
        },
      }),
    ),
    /active requester/i,
  );
  assert.deepEqual(await service.getWorkspace(), before);
});

test("database transaction rollback restores rows after a failure", async () => {
  const before = await service.getWorkspace();
  await assert.rejects(migrationTools.inTransaction(testPool, async (client) => {
    await client.query("DELETE FROM requests");
    throw new Error("force rollback");
  }), /force rollback/);
  assert.deepEqual(await service.getWorkspace(), before);
});

test("database enforces subcategory-parent and assignee-status relationships", async () => {
  const data = await service.getWorkspace();
  const subcategory = data.data.subcategories[0];
  assert.ok(subcategory);
  const timestamp = new Date().toISOString();
  await assert.rejects(migrationTools.inTransaction(testPool, async (client) => {
    await client.query(
      `INSERT INTO requests (
        id, title, description, requester_id, category_id, subcategory_id, status,
        urgency_score, created_at, updated_at
      ) VALUES ($1, 'Invalid category', 'Test FK', $2, $3, $4, 'New', 0, $5, $5)`,
      ["fk-invalid-subcategory", data.data.requesters[0].id, "category-other", subcategory.id, timestamp],
    );
  }), /foreign key/i);

  await assert.rejects(migrationTools.inTransaction(testPool, async (client) => {
    await client.query(
      `INSERT INTO requests (
        id, title, description, requester_id, category_id, status,
        urgency_score, created_at, updated_at
      ) VALUES ($1, 'Unassigned', 'Test deferred check', $2, 'category-other', 'New', 0, $3, $3)`,
      ["unassigned-status-check", data.data.requesters[0].id, timestamp],
    );
    await client.query(
      "UPDATE requests SET status = 'Assigned', updated_at = $1 WHERE id = $2",
      [timestamp, "unassigned-status-check"],
    );
  }), /require at least one assignee/i);

  const check = await testPool.query(
    "SELECT count(*)::int AS count FROM requests WHERE id IN ('fk-invalid-subcategory', 'unassigned-status-check')",
  );
  assert.equal(check.rows[0].count, 0);
});

test("database enforces globally unique immutable record IDs", async () => {
  const data = await service.getWorkspace();
  const staff = data.data.staff[0];
  assert.ok(staff);
  await assert.rejects(migrationTools.inTransaction(testPool, async (client) => {
    await client.query(
      `INSERT INTO requesters (id, name, email, is_active, created_at, updated_at)
       VALUES ($1, 'Duplicate ID', 'duplicate-id@example.test', true, now(), now())`,
      [staff.id],
    );
  }), /duplicate key/i);
});

test("stale concurrent revisions are rejected without losing the winner", async () => {
  const current = await service.getWorkspace();
  const commands = ["Concurrent test one", "Concurrent test two"].map((name) =>
    operationTools.validateOperationCommand({
      type: "createSubcategory",
      parentCategoryId: "category-other",
      name,
    }),
  );
  const results = await Promise.allSettled(commands.map((command) =>
    service.runWorkspaceOperation(current.revision, command),
  ));
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  const rejected = results.find((result) => result.status === "rejected");
  assert.ok(rejected && rejected.status === "rejected");
  assert.match(String(rejected.reason), /revision is stale/i);
});

test("backup restoration atomically replaces workspace data", async () => {
  const current = await service.getWorkspace();
  const backup = backupTools.exportBackup(current.data);
  const updated = await service.runWorkspaceOperation(
    current.revision,
    operationTools.validateOperationCommand({
      type: "createSubcategory",
      parentCategoryId: "category-other",
      name: "Temporary before restore",
    }),
  );
  const restored = await service.restoreWorkspaceBackup(updated.revision, backup);
  assert.deepEqual(restored.data, current.data);
  assert.equal(restored.revision, updated.revision + 1);
});
