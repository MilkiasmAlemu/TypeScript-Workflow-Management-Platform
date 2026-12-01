import assert from "node:assert/strict";
import test from "node:test";
import { createSampleData } from "@/data/sample-data";
import {
  activateRequester,
  activateStaff,
  createRequester,
  createStaff,
  createSubcategory,
  deactivateRequester,
  deactivateStaff,
  deleteSubcategory,
  updateSubcategory,
} from "@/lib/directories";
import { getPriority } from "@/lib/priority";
import {
  addProgressNote,
  archiveRequest,
  assignStaff,
  completeRequest,
  createRequest,
  deleteRequest,
  editRequest,
  reopenRequest,
  reorderAssignees,
  restoreRequest,
  transitionRequest,
  unassignStaff,
} from "@/lib/requests";
import { assertValidAppData, DomainError } from "@/lib/validation";
import type { AppData, OperationContext } from "@/types/domain";

const operationTime = "2026-10-13T10:00:00.000Z";

function context(): OperationContext {
  let nextId = 0;
  return {
    now: () => operationTime,
    createId: () => `generated-${++nextId}`,
  };
}

function createInProgressRequest() {
  const data = createSampleData();
  const assigned = assignStaff(data, "request-1001", "staff-301", undefined, context());
  return transitionRequest(
    assigned,
    "request-1001",
    "In Progress",
    undefined,
    context(),
  );
}

test("priority boundaries classify decimal urgency scores", () => {
  assert.equal(getPriority(0), "Low");
  assert.equal(getPriority(29.99), "Low");
  assert.equal(getPriority(30), "Medium");
  assert.equal(getPriority(59.99), "Medium");
  assert.equal(getPriority(60), "High");
  assert.equal(getPriority(89.99), "High");
  assert.equal(getPriority(90), "Critical");
  assert.equal(getPriority(100), "Critical");
});

test("rejects invalid urgency values and malformed application data", () => {
  for (const value of [-0.01, 100.01, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.throws(() => getPriority(value), RangeError);
  }
  const data = createSampleData();
  const invalid = structuredClone(data) as AppData;
  invalid.requests[0].urgencyScore = 101;
  assert.throws(() => assertValidAppData(invalid), DomainError);
  const duplicateId = structuredClone(data) as AppData;
  duplicateId.staff[0].id = duplicateId.staff[1].id;
  assert.throws(() => assertValidAppData(duplicateId), DomainError);
  const duplicateAssignee = structuredClone(data) as AppData;
  duplicateAssignee.requests[1].assigneeIds.push("staff-301");
  assert.throws(() => assertValidAppData(duplicateAssignee), DomainError);
  assert.throws(
    () =>
      createRequest(
        data,
        {
          title: " ",
          description: "Details",
          requesterId: "requester-201",
          categoryId: "category-hardware",
        },
        context(),
      ),
    DomainError,
  );
});

test("validates request category and subcategory relationships", () => {
  const data = createSampleData();
  assert.throws(
    () =>
      createRequest(
        data,
        {
          title: "Wrong category",
          description: "This subcategory belongs to hardware.",
          requesterId: "requester-201",
          categoryId: "category-network",
          subcategoryId: "subcategory-laptops",
        },
        context(),
      ),
    DomainError,
  );
  const invalid = structuredClone(data) as AppData;
  invalid.requests[0].subcategoryId = "unknown-subcategory";
  assert.throws(() => assertValidAppData(invalid), DomainError);
});

test("enforces controlled status transitions and automatic status history", () => {
  const data = createSampleData();
  assert.throws(
    () =>
      transitionRequest(
        data,
        "request-1001",
        "Assigned",
        undefined,
        context(),
      ),
    DomainError,
  );

  const assigned = assignStaff(
    data,
    "request-1001",
    "staff-301",
    undefined,
    context(),
  );
  const assignedRequest = assigned.requests.find(
    (request) => request.id === "request-1001",
  );
  assert.equal(assignedRequest?.status, "Assigned");
  assert.equal(
    assignedRequest?.activities.at(-1)?.type,
    "status_changed",
  );
  const inProgress = transitionRequest(
    assigned,
    "request-1001",
    "In Progress",
    undefined,
    context(),
  );
  const waiting = transitionRequest(
    inProgress,
    "request-1001",
    "Waiting",
    undefined,
    context(),
  );
  const returned = transitionRequest(
    waiting,
    "request-1001",
    "In Progress",
    undefined,
    context(),
  );
  assert.equal(
    returned.requests.find((request) => request.id === "request-1001")?.status,
    "In Progress",
  );
  assert.throws(
    () =>
      transitionRequest(
        returned,
        "request-1001",
        "New",
        undefined,
        context(),
      ),
    DomainError,
  );
});

test("requires active assignees and retains one in active workflows", () => {
  const data = createSampleData();
  assert.throws(
    () =>
      assignStaff(
        data,
        "request-1001",
        "staff-304",
        undefined,
        context(),
      ),
    DomainError,
  );
  const assigned = assignStaff(
    data,
    "request-1001",
    "staff-301",
    undefined,
    context(),
  );
  const twoAssignees = assignStaff(
    assigned,
    "request-1001",
    "staff-302",
    undefined,
    context(),
  );
  const reordered = reorderAssignees(
    twoAssignees,
    "request-1001",
    ["staff-302", "staff-301"],
    undefined,
    context(),
  );
  assert.deepEqual(
    reordered.requests.find((request) => request.id === "request-1001")
      ?.assigneeIds,
    ["staff-302", "staff-301"],
  );
  assert.throws(
    () =>
      reorderAssignees(
        reordered,
        "request-1001",
        ["staff-301", "staff-301"],
        undefined,
        context(),
      ),
    DomainError,
  );
  const inProgress = transitionRequest(
    reordered,
    "request-1001",
    "In Progress",
    undefined,
    context(),
  );
  const oneAssignee = unassignStaff(
    inProgress,
    "request-1001",
    "staff-301",
    undefined,
    context(),
  );
  assert.throws(
    () =>
      unassignStaff(
        oneAssignee,
        "request-1001",
        "staff-302",
        undefined,
        context(),
      ),
    DomainError,
  );
});

test("returns an unassigned Assigned request to New", () => {
  const assigned = assignStaff(
    createSampleData(),
    "request-1001",
    "staff-301",
    undefined,
    context(),
  );
  const returned = unassignStaff(
    assigned,
    "request-1001",
    "staff-301",
    undefined,
    context(),
  );
  const request = returned.requests.find((item) => item.id === "request-1001");
  assert.equal(request?.status, "New");
  assert.deepEqual(request?.assigneeIds, []);
  assert.equal(request?.activities.at(-1)?.type, "status_changed");
});

test("completes requests and reopens only with a reason", () => {
  const inProgress = createInProgressRequest();
  const completed = completeRequest(
    inProgress,
    "request-1001",
    undefined,
    context(),
  );
  const completedRequest = completed.requests.find(
    (request) => request.id === "request-1001",
  );
  assert.equal(completedRequest?.status, "Completed");
  assert.equal(completedRequest?.completedAt, operationTime);
  assert.throws(
    () =>
      reopenRequest(
        completed,
        "request-1001",
        " ",
        undefined,
        context(),
      ),
    DomainError,
  );
  const reopened = reopenRequest(
    completed,
    "request-1001",
    "The issue returned after testing.",
    undefined,
    context(),
  );
  const reopenedRequest = reopened.requests.find(
    (request) => request.id === "request-1001",
  );
  assert.equal(reopenedRequest?.status, "In Progress");
  assert.equal(reopenedRequest?.completedAt, undefined);
  assert.deepEqual(
    reopenedRequest?.activities.slice(-2).map((activity) => activity.type),
    ["status_changed", "reopened"],
  );
  assert.equal(reopenedRequest?.activities.at(-1)?.message.includes("returned"), true);
});

test("archives, restores, records notes, and deletes requests immutably", () => {
  const data = createSampleData();
  const archived = archiveRequest(
    data,
    "request-1001",
    "staff-301",
    context(),
  );
  assert.equal(data.requests[0].archivedAt, undefined);
  assert.equal(archived.requests[0].archivedAt, operationTime);
  assert.equal(archived.requests[0].archivedByStaffId, "staff-301");
  assert.equal(archived.requests[0].activities.at(-1)?.type, "archived");
  const restored = restoreRequest(
    archived,
    "request-1001",
    "staff-301",
    context(),
  );
  assert.equal(restored.requests[0].archivedAt, undefined);
  assert.equal(restored.requests[0].activities.at(-1)?.type, "restored");
  const noted = addProgressNote(
    restored,
    "request-1001",
    "Replacement battery requested.",
    "staff-301",
    context(),
  );
  assert.equal(noted.requests[0].activities.at(-1)?.type, "progress_note");
  const deleted = deleteRequest(noted, "request-1001");
  assert.equal(deleted.requests.some((request) => request.id === "request-1001"), false);
  assert.equal(noted.requests.length, 5);
});

test("deactivation preserves historical references but blocks new use", () => {
  const data = createSampleData();
  const deactivatedStaff = deactivateStaff(data, "staff-301", context());
  assert.deepEqual(
    deactivatedStaff.requests.find((request) => request.id === "request-1002")
      ?.assigneeIds,
    ["staff-301"],
  );
  assert.throws(
    () =>
      assignStaff(
        deactivatedStaff,
        "request-1001",
        "staff-301",
        undefined,
        context(),
      ),
    DomainError,
  );
  const deactivatedRequester = deactivateRequester(
    data,
    "requester-201",
    context(),
  );
  assert.equal(deactivatedRequester.requests[0].requesterId, "requester-201");
  assert.throws(
    () =>
      createRequest(
        deactivatedRequester,
        {
          title: "New request",
          description: "Should not use a deactivated requester.",
          requesterId: "requester-201",
          categoryId: "category-other",
        },
        context(),
      ),
    DomainError,
  );
  assert.equal(
    activateRequester(deactivatedRequester, "requester-201", context())
      .requesters.find((requester) => requester.id === "requester-201")
      ?.isActive,
    true,
  );
  assert.equal(
    activateStaff(deactivatedStaff, "staff-301", context()).staff.find(
      (staff) => staff.id === "staff-301",
    )?.isActive,
    true,
  );
});

test("manages subcategories without breaking existing request references", () => {
  const data = createSampleData();
  assert.throws(
    () => deleteSubcategory(data, "subcategory-laptops"),
    DomainError,
  );
  assert.throws(
    () =>
      updateSubcategory(
        data,
        "subcategory-laptops",
        { parentCategoryId: "category-network" },
        context(),
      ),
    DomainError,
  );
  const added = createSubcategory(
    data,
    "category-other",
    "Building services",
    context(),
  );
  const addedSubcategory = added.subcategories.at(-1);
  assert.ok(addedSubcategory);
  const renamed = updateSubcategory(
    added,
    addedSubcategory.id,
    { name: "Facilities" },
    context(),
  );
  assert.equal(renamed.subcategories.at(-1)?.name, "Facilities");
  const removed = deleteSubcategory(renamed, addedSubcategory.id);
  assert.equal(
    removed.subcategories.some((item) => item.id === addedSubcategory.id),
    false,
  );
});

test("creates and edits records with normalized unique emails", () => {
  const data = createSampleData();
  const newStaff = createStaff(
    data,
    { name: "Jamie Park", email: "JAMIE.PARK@example.test" },
    context(),
  );
  assert.equal(newStaff.staff.at(-1)?.email, "jamie.park@example.test");
  const withRequester = createRequester(
    newStaff,
    { name: "Jamie Park", email: "jamie.park@example.test" },
    context(),
  );
  assert.equal(withRequester.requesters.at(-1)?.email, "jamie.park@example.test");
  assert.throws(
    () =>
      createRequester(
        withRequester,
        { name: "Duplicate", email: "AVERY.BROOKS@example.test" },
        context(),
      ),
    DomainError,
  );
  const updated = editRequest(
    data,
    "request-1001",
    { title: "Updated battery issue", urgencyScore: 29.5 },
    context(),
  );
  assert.equal(updated.requests[0].title, "Updated battery issue");
  assert.equal(updated.requests[0].urgencyScore, 29.5);
});
