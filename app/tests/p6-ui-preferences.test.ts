import assert from "node:assert/strict";
import test from "node:test";
import { createSampleData } from "@/data/sample-data";
import { resolveAppearance, parseAppearance } from "@/lib/appearance";
import { groupRequestsByStatus, REQUEST_STATUSES } from "@/lib/kanban";
import { createEmptyRequestFilters } from "@/lib/request-query";
import {
  applySavedView,
  createSavedView,
  parseSavedViews,
  serializeSavedViews,
  type RequestViewState,
} from "@/lib/saved-views";

test("saved views serialize, validate, and restore search, filters, and sorting", () => {
  const view: RequestViewState = {
    query: "laptop",
    filters: createEmptyRequestFilters(),
    sort: { field: "createdAt", direction: "asc" },
  };
  view.filters.status.Assigned = "include";
  view.filters.priority.High = "exclude";
  const saved = createSavedView("  Laptop follow-up  ", view, () => "saved-view-1");

  const restored = parseSavedViews(serializeSavedViews([saved]));
  assert.equal(restored.length, 1);
  assert.deepEqual(applySavedView(restored[0]), {
    query: "laptop",
    filters: view.filters,
    sort: { field: "createdAt", direction: "asc" },
  });
  assert.throws(() => parseSavedViews(JSON.stringify([saved, saved])), /unique IDs and names/);
});

test("saved views reject malformed JSON and invalid filter selections", () => {
  assert.throws(() => parseSavedViews("{"), /valid JSON/);
  const saved = createSavedView("View", {
    query: "",
    filters: createEmptyRequestFilters(),
    sort: { field: "urgency", direction: "desc" },
  }, () => "view");
  saved.filters.status.New = "include";
  const malformed = serializeSavedViews([saved]).replace('"New":"include"', '"New":"sometimes"');
  assert.throws(() => parseSavedViews(malformed), /invalid filter selection/);
});

test("appearance supports explicit and system-resolved themes", () => {
  assert.equal(parseAppearance("dark"), "dark");
  assert.equal(parseAppearance("not-a-theme"), "system");
  assert.equal(resolveAppearance("system", true), "dark");
  assert.equal(resolveAppearance("system", false), "light");
  assert.equal(resolveAppearance("light", true), "light");
});

test("Kanban groups every matching request into exactly one workflow status", () => {
  const requests = createSampleData().requests;
  const grouped = groupRequestsByStatus(requests);
  assert.deepEqual(REQUEST_STATUSES.map((status) => grouped[status].length), [1, 1, 1, 1, 1]);
  assert.equal(REQUEST_STATUSES.reduce((count, status) => count + grouped[status].length, 0), requests.length);
});
