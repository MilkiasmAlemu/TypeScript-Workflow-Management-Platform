import {
  createEmptyRequestFilters,
  type RequestFilters,
  type RequestSort,
} from "@/lib/request-query";

export const SAVED_VIEWS_KEY = "service-desk.saved-views";

export interface SavedView {
  id: string;
  name: string;
  query: string;
  filters: RequestFilters;
  sort: RequestSort;
}

export interface RequestViewState {
  query: string;
  filters: RequestFilters;
  sort: RequestSort;
}

export const DEFAULT_REQUEST_VIEW: RequestViewState = {
  query: "",
  filters: createEmptyRequestFilters(),
  sort: { field: "urgency", direction: "desc" },
};

const FILTER_FIELDS = [
  "status",
  "priority",
  "category",
  "subcategory",
  "assignee",
  "requester",
] as const;
const SORT_FIELDS = ["urgency", "title", "createdAt", "updatedAt"] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseSavedViews(raw: string): SavedView[] {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new Error("Saved views are not valid JSON.");
  }
  if (!Array.isArray(value)) throw new Error("Saved views must be a list.");

  const ids = new Set<string>();
  const names = new Set<string>();
  return value.map((entry, index) => {
    if (
      !isRecord(entry) ||
      typeof entry.id !== "string" ||
      entry.id.trim() === "" ||
      typeof entry.name !== "string" ||
      entry.name.trim() === "" ||
      typeof entry.query !== "string" ||
      !isRecord(entry.filters) ||
      !isRecord(entry.sort) ||
      typeof entry.sort.field !== "string" ||
      !SORT_FIELDS.includes(entry.sort.field as (typeof SORT_FIELDS)[number]) ||
      (entry.sort.direction !== "asc" && entry.sort.direction !== "desc")
    ) {
      throw new Error(`Saved view ${index + 1} has an invalid structure.`);
    }

    const entryFilters = entry.filters;
    if (!isRecord(entryFilters)) {
      throw new Error(`Saved view ${index + 1} has invalid filters.`);
    }
    const filterKeys = Object.keys(entryFilters);
    if (filterKeys.length !== FILTER_FIELDS.length || FILTER_FIELDS.some((field) => !isRecord(entryFilters[field]))) {
      throw new Error(`Saved view ${index + 1} has invalid filters.`);
    }
    const filters = createEmptyRequestFilters();
    for (const field of FILTER_FIELDS) {
      const selected = entryFilters[field];
      if (!isRecord(selected)) throw new Error(`Saved view ${index + 1} has invalid filters.`);
      for (const [id, selection] of Object.entries(selected)) {
        if (selection !== "include" && selection !== "exclude") {
          throw new Error(`Saved view ${index + 1} has an invalid filter selection.`);
        }
        filters[field][id] = selection;
      }
    }

    const id = entry.id.trim();
    const name = entry.name.trim();
    if (ids.has(id) || names.has(name.toLocaleLowerCase())) {
      throw new Error("Saved views must have unique IDs and names.");
    }
    ids.add(id);
    names.add(name.toLocaleLowerCase());
    return {
      id,
      name,
      query: entry.query,
      filters,
      sort: {
        field: entry.sort.field as RequestSort["field"],
        direction: entry.sort.direction,
      },
    };
  });
}

export function serializeSavedViews(views: readonly SavedView[]): string {
  return JSON.stringify(views);
}

export function createSavedView(
  name: string,
  view: RequestViewState,
  createId: () => string = () => globalThis.crypto.randomUUID(),
): SavedView {
  const normalizedName = name.trim();
  if (!normalizedName) throw new Error("Enter a name for this saved view.");
  return {
    id: createId(),
    name: normalizedName,
    query: view.query,
    filters: structuredClone(view.filters),
    sort: { ...view.sort },
  };
}

export function applySavedView(saved: SavedView): RequestViewState {
  return {
    query: saved.query,
    filters: structuredClone(saved.filters),
    sort: { ...saved.sort },
  };
}
