import assert from "node:assert/strict";
import test from "node:test";
import { createSampleData } from "@/data/sample-data";
import {
  executeOperationCommand,
  validateOperationCommand,
} from "@/lib/api-operations";

const context = {
  now: () => "2026-10-20T12:00:00.000Z",
  createId: (() => {
    let id = 0;
    return () => `api-test-${++id}`;
  })(),
};

test("serializable commands validate and execute existing domain operations", () => {
  const data = createSampleData();
  const command = validateOperationCommand({
    type: "createRequest",
    input: {
      title: "API request",
      description: "Created through the operation endpoint",
      requesterId: data.requesters[0].id,
      categoryId: "category-hardware",
      urgencyScore: 54.75,
    },
  });
  const next = executeOperationCommand(data, command, context);

  assert.equal(next.requests.length, data.requests.length + 1);
  assert.equal(next.requests.at(-1)?.urgencyScore, 54.75);
  assert.equal(next.requests.at(-1)?.status, "New");
});

test("atomic request creation preserves submitted assignee order", () => {
  const data = createSampleData();
  const command = validateOperationCommand({
    type: "createRequestWithAssignees",
    input: {
      title: "Assigned during creation",
      description: "New requests can be created with their ordered initial assignees.",
      requesterId: data.requesters[0].id,
      categoryId: "category-software",
      urgencyScore: 60,
    },
    staffIds: ["staff-303", "staff-301"],
  });
  const next = executeOperationCommand(data, command, context);
  const created = next.requests.at(-1);
  assert.deepEqual(created?.assigneeIds, ["staff-303", "staff-301"]);
  assert.equal(created?.status, "Assigned");
});

test("runtime command validation rejects malformed and unsupported operations", () => {
  assert.throws(
    () => validateOperationCommand({ type: "unknownOperation" }),
    /unsupported operation/i,
  );
  assert.throws(
    () => validateOperationCommand({
      type: "transitionRequest",
      requestId: "request-1",
      status: "Bogus",
    }),
    /valid request status/i,
  );
  assert.throws(
    () => validateOperationCommand({
      type: "createRequest",
      input: { title: "Missing fields" },
    }),
    /description is required/i,
  );
  assert.throws(
    () => validateOperationCommand({
      type: "batch",
      commands: [{ type: "batch", commands: [{ type: "deleteRequest", requestId: "request-1" }] }],
    }),
    /cannot be nested/i,
  );
});
