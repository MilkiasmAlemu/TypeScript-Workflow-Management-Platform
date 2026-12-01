import assert from "node:assert/strict";
import test from "node:test";
import { mapWorkspaceRows } from "@/lib/db-mapping";

test("database mapping preserves assignee and activity order and nullable request fields", () => {
  const mapped = mapWorkspaceRows({
    categories: [{ id: "category-hardware", name: "Hardware" }],
    subcategories: [],
    staff: [],
    requesters: [],
    requests: [{
      id: "request-1",
      title: "Device",
      description: "Replace device",
      requester_id: "requester-1",
      category_id: "category-hardware",
      subcategory_id: null,
      status: "New",
      urgency_score: "34.25",
      created_at: new Date("2026-10-01T10:00:00.000Z"),
      updated_at: new Date("2026-10-01T11:00:00.000Z"),
      completed_at: null,
      archived_at: null,
      archived_by_staff_id: null,
    }],
    assignees: [
      { request_id: "request-1", staff_id: "staff-primary", position: 0 },
      { request_id: "request-1", staff_id: "staff-support", position: 1 },
    ],
    activities: [
      {
        id: "activity-1",
        request_id: "request-1",
        position: 0,
        created_at: new Date("2026-10-01T10:00:00.000Z"),
        actor_staff_id: null,
        event_type: "created",
        message: "Created",
        from_status: null,
        to_status: null,
      },
      {
        id: "activity-2",
        request_id: "request-1",
        position: 1,
        created_at: new Date("2026-10-01T10:05:00.000Z"),
        actor_staff_id: null,
        event_type: "status_changed",
        message: "Status changed",
        from_status: "New",
        to_status: "Assigned",
      },
    ],
  });

  assert.deepEqual(mapped.requests[0].assigneeIds, ["staff-primary", "staff-support"]);
  assert.deepEqual(mapped.requests[0].activities.map((activity) => activity.id), ["activity-1", "activity-2"]);
  assert.equal(mapped.requests[0].urgencyScore, 34.25);
  assert.equal(mapped.requests[0].completedAt, undefined);
  assert.equal(mapped.requests[0].subcategoryId, undefined);
  assert.equal(mapped.requests[0].activities[1].type, "status_changed");
});
