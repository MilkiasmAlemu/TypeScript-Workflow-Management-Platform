import assert from "node:assert/strict";
import test from "node:test";
import { createSampleData } from "@/data/sample-data";
import { calculateAnalytics } from "@/lib/analytics";
import type { Activity, AppData } from "@/types/domain";

function activity(
  id: string,
  requestId: string,
  type: "status_changed" | "reopened",
  createdAt: string,
): Activity {
  if (type === "reopened") {
    return {
      id,
      requestId,
      type,
      fromStatus: "Completed",
      toStatus: "In Progress",
      createdAt,
      message: "Request reopened for follow-up.",
    };
  }
  return {
    id,
    requestId,
    type,
    fromStatus: "In Progress",
    toStatus: "Completed",
    createdAt,
    message: "Status changed to Completed.",
  };
}

test("operational status, priority, and critical statistics exclude archived requests", () => {
  const data = createSampleData();
  data.requests[0].archivedAt = "2026-10-12T15:00:00.000Z";
  const summary = calculateAnalytics(data, "month", new Date(2026, 9, 15, 12));
  assert.equal(summary.total, 4);
  assert.equal(summary.unresolved, 3);
  assert.equal(summary.completed, 1);
  assert.equal(summary.criticalUnresolved, 1);
  assert.deepEqual(summary.statuses.map(({ count }) => count), [0, 1, 1, 1, 1]);
  assert.deepEqual(summary.priorities.map(({ count }) => count), [0, 2, 1, 1]);
});

test("workload counts unresolved primary and supporting assignments separately", () => {
  const data = createSampleData();
  const summary = calculateAnalytics(data, "month", new Date(2026, 9, 15, 12));
  const workload = new Map(summary.staffWorkload.map((staff) => [staff.staffId, staff]));
  assert.deepEqual(
    {
      primary: workload.get("staff-301")?.primary,
      supporting: workload.get("staff-301")?.supporting,
      total: workload.get("staff-301")?.total,
    },
    { primary: 2, supporting: 0, total: 2 },
  );
  assert.deepEqual(
    {
      primary: workload.get("staff-303")?.primary,
      supporting: workload.get("staff-303")?.supporting,
      total: workload.get("staff-303")?.total,
    },
    { primary: 0, supporting: 1, total: 1 },
  );
  assert.equal(workload.get("staff-304")?.total, 0);
});

test("historical periods use creation and completion event timestamps", () => {
  const data = createSampleData();
  const now = new Date(2026, 9, 15, 12);
  const today = calculateAnalytics(data, "today", now).history;
  assert.equal(today.requestsReceived, 0);
  assert.equal(today.requestsCompleted, 0);

  const week = calculateAnalytics(data, "week", now).history;
  assert.equal(week.requestsReceived, 5);
  assert.equal(week.requestsCompleted, 1);
  assert.equal(week.averageResolutionMs, 30 * 60 * 1000);
  assert.equal(week.trends.length, 4);

  const year = calculateAnalytics(data, "year", now).history;
  assert.equal(year.requestsReceived, 5);
  assert.equal(year.requestsCompleted, 1);
  assert.equal(year.trends.length, 10);
});

test("completion history counts a reopened request once and uses its latest in-period completion", () => {
  const data = createSampleData();
  const request = data.requests.find((item) => item.id === "request-1003");
  assert.ok(request);
  request.activities.push(
    activity("analytics-complete-1", request.id, "status_changed", "2026-10-13T10:00:00.000Z"),
    activity("analytics-reopen", request.id, "reopened", "2026-10-14T10:00:00.000Z"),
    activity("analytics-complete-2", request.id, "status_changed", "2026-10-14T12:00:00.000Z"),
    activity("analytics-reopen-2", request.id, "reopened", "2026-10-14T13:00:00.000Z"),
    activity("analytics-complete-3", request.id, "status_changed", "2026-10-15T11:00:00.000Z"),
  );
  const summary = calculateAnalytics(data, "week", new Date(2026, 9, 15, 12)).history;
  assert.equal(summary.requestsCompleted, 2);
  assert.equal(summary.averageResolutionMs, (30 * 60 * 1000 + 69 * 60 * 60 * 1000) / 2);
  assert.equal(summary.trends.find((point) => point.key === "2026-10-14")?.completed, 1);
  assert.equal(summary.trends.find((point) => point.key === "2026-10-15")?.completed, 1);
});

test("archived requests remain in historical figures and missing completion time is not fabricated", () => {
  const data = createSampleData();
  const archived = data.requests.find((item) => item.id === "request-1005");
  assert.ok(archived);
  archived.archivedAt = "2026-10-13T10:00:00.000Z";
  archived.activities = archived.activities.filter(
    (item) => !(item.type === "status_changed" && item.toStatus === "Completed"),
  );
  archived.completedAt = undefined;
  const history = calculateAnalytics(data, "week", new Date(2026, 9, 15, 12)).history;
  assert.equal(history.requestsReceived, 5);
  assert.equal(history.requestsCompleted, 0);
  assert.equal(history.averageResolutionMs, null);
});

test("empty datasets return zero counts, null averages, and no all-time trend buckets", () => {
  const data = createSampleData();
  const empty: AppData = {
    ...data,
    requests: [],
    staff: [],
    requesters: [],
    subcategories: [],
  };
  const summary = calculateAnalytics(empty, "all", new Date(2026, 9, 15, 12));
  assert.equal(summary.total, 0);
  assert.equal(summary.unresolved, 0);
  assert.equal(summary.criticalUnresolved, 0);
  assert.equal(summary.history.averageResolutionMs, null);
  assert.deepEqual(summary.history.trends, []);
  assert.equal(summary.categories.length, 5);
  assert.equal(summary.staffWorkload.length, 0);
});
