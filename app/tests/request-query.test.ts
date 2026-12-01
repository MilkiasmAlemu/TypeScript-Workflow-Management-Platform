import assert from "node:assert/strict";
import test from "node:test";
import { createSampleData } from "@/data/sample-data";
import {
  createEmptyRequestFilters,
  filterRequests,
  queryRequests,
  searchRequests,
  sortRequests,
  type RequestSort,
} from "@/lib/request-query";
import type { AppData } from "@/types/domain";

const defaultSort: RequestSort = { field: "urgency", direction: "desc" };

function ids(requests: readonly { id: string }[]) {
  return requests.map((request) => request.id);
}

test("search is case-insensitive across IDs, descriptions, requesters, and assignees", () => {
  const data = createSampleData();
  assert.deepEqual(ids(searchRequests(data.requests, data, "REQ-1001")), ["request-1001"]);
  assert.deepEqual(ids(searchRequests(data.requests, data, "request-1001")), ["request-1001"]);
  assert.deepEqual(ids(searchRequests(data.requests, data, "BATTERY HEALTH")), ["request-1001"]);
  assert.deepEqual(ids(searchRequests(data.requests, data, "AVERY BROOKS")), ["request-1001"]);
  assert.deepEqual(ids(searchRequests(data.requests, data, "RILEY CHEN")), ["request-1003"]);
});

test("multiple included values within a property use OR semantics", () => {
  const data = createSampleData();
  const filters = createEmptyRequestFilters();
  filters.status.New = "include";
  filters.status.Waiting = "include";
  assert.deepEqual(ids(filterRequests(data.requests, filters)), ["request-1001", "request-1004"]);
});

test("excluded values are removed and take precedence over inclusions", () => {
  const data = createSampleData();
  const filters = createEmptyRequestFilters();
  filters.status.Waiting = "include";
  filters.status["In Progress"] = "include";
  filters.status.Waiting = "exclude";
  assert.deepEqual(ids(filterRequests(data.requests, filters)), ["request-1003"]);
});

test("an exclusion wins when a request matches both included and excluded assignees", () => {
  const data = createSampleData();
  const filters = createEmptyRequestFilters();
  filters.assignee["staff-301"] = "include";
  filters.assignee["staff-302"] = "include";
  filters.assignee["staff-303"] = "exclude";
  assert.deepEqual(ids(filterRequests(data.requests, filters)), [
    "request-1002",
    "request-1004",
    "request-1005",
  ]);
});

test("assignee filters match any ordered assignee, including supporting assignees", () => {
  const data = createSampleData();
  const filters = createEmptyRequestFilters();
  filters.assignee["staff-301"] = "include";
  filters.assignee["staff-303"] = "include";
  assert.deepEqual(ids(filterRequests(data.requests, filters)), [
    "request-1002",
    "request-1003",
    "request-1004",
  ]);
});

test("filters across different properties combine with AND", () => {
  const data = createSampleData();
  const filters = createEmptyRequestFilters();
  filters.status.Assigned = "include";
  filters.category["category-software"] = "include";
  filters.priority.Medium = "include";
  assert.deepEqual(ids(filterRequests(data.requests, filters)), ["request-1002"]);
});

test("parent category includes its subcategories and subcategory filters narrow it", () => {
  const data = createSampleData();
  const parentFilters = createEmptyRequestFilters();
  parentFilters.category["category-hardware"] = "include";
  assert.deepEqual(ids(filterRequests(data.requests, parentFilters)), [
    "request-1001",
    "request-1005",
  ]);

  parentFilters.subcategory["subcategory-laptops"] = "include";
  assert.deepEqual(ids(filterRequests(data.requests, parentFilters)), ["request-1001"]);
});

test("sorting supports both directions and keeps ties deterministic", () => {
  const data = createSampleData();
  const requests = structuredClone(data.requests) as AppData["requests"];
  requests[0].urgencyScore = 74;
  requests.forEach((request, index) => {
    request.createdAt = `2026-10-${String(12 + index).padStart(2, "0")}T14:00:00.000Z`;
    request.updatedAt = `2026-10-${String(12 + index).padStart(2, "0")}T15:00:00.000Z`;
  });
  const urgencyDescending = sortRequests(requests, { field: "urgency", direction: "desc" });
  const urgencyAscending = sortRequests(requests, { field: "urgency", direction: "asc" });
  assert.deepEqual(ids(urgencyDescending).slice(0, 3), [
    "request-1004",
    "request-1001",
    "request-1003",
  ]);
  assert.deepEqual(ids(urgencyAscending).slice(0, 2), ["request-1002", "request-1005"]);

  const titleAscending = sortRequests(requests, { field: "title", direction: "asc" });
  const titleDescending = sortRequests(requests, { field: "title", direction: "desc" });
  assert.equal(titleAscending[0].title, "Install approved design software");
  assert.equal(titleDescending[0].title, "Restore access to the finance reporting folder");

  assert.deepEqual(
    ids(sortRequests(requests, { field: "createdAt", direction: "asc" })).slice(0, 2),
    ["request-1001", "request-1002"],
  );
  assert.deepEqual(
    ids(sortRequests(requests, { field: "createdAt", direction: "desc" })).slice(0, 2),
    ["request-1005", "request-1004"],
  );
  assert.deepEqual(
    ids(sortRequests(requests, { field: "updatedAt", direction: "asc" })).slice(0, 2),
    ["request-1001", "request-1002"],
  );
  assert.deepEqual(
    ids(sortRequests(requests, { field: "updatedAt", direction: "desc" })).slice(0, 2),
    ["request-1005", "request-1004"],
  );
});

test("query excludes archived requests by default and never mutates the source collection", () => {
  const data = createSampleData();
  const archived = structuredClone(data.requests) as AppData["requests"];
  archived[0].archivedAt = "2026-10-13T10:00:00.000Z";
  const originalOrder = ids(archived);
  const results = queryRequests(archived, data, {
    query: "",
    filters: createEmptyRequestFilters(),
    sort: defaultSort,
  });
  assert.equal(results.some((request) => request.id === "request-1001"), false);
  const archivedResults = queryRequests(archived, data, {
    query: "",
    filters: createEmptyRequestFilters(),
    sort: defaultSort,
    includeArchived: true,
  });
  assert.deepEqual(ids(archivedResults), ["request-1001"]);
  assert.deepEqual(ids(archived), originalOrder);
  assert.deepEqual(ids(sortRequests(archived, defaultSort)), ids(archived).toSorted((a, b) => {
    const requestMap = new Map(archived.map((request) => [request.id, request]));
    return requestMap.get(b)!.urgencyScore - requestMap.get(a)!.urgencyScore || a.localeCompare(b);
  }));
});
