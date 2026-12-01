import { getPriority } from "@/lib/priority";
import type { AppData, Request } from "@/types/domain";

export type RequestFilterField =
  | "status"
  | "priority"
  | "category"
  | "subcategory"
  | "assignee"
  | "requester";

export type FilterSelection = "include" | "exclude";
export type RequestFilters = Record<
  RequestFilterField,
  Record<string, FilterSelection>
>;

export type RequestSortField = "urgency" | "title" | "createdAt" | "updatedAt";
export type SortDirection = "asc" | "desc";

export interface RequestSort {
  field: RequestSortField;
  direction: SortDirection;
}

export interface RequestQueryOptions {
  query: string;
  filters: RequestFilters;
  sort: RequestSort;
  includeArchived?: boolean;
}

export function createEmptyRequestFilters(): RequestFilters {
  return {
    status: {},
    priority: {},
    category: {},
    subcategory: {},
    assignee: {},
    requester: {},
  };
}

function requestValues(
  request: Request,
  field: RequestFilterField,
): string[] {
  switch (field) {
    case "status":
      return [request.status];
    case "priority":
      return [getPriority(request.urgencyScore)];
    case "category":
      return [request.categoryId];
    case "subcategory":
      return request.subcategoryId ? [request.subcategoryId] : [];
    case "assignee":
      return request.assigneeIds;
    case "requester":
      return [request.requesterId];
  }
}

function matchesField(
  request: Request,
  field: RequestFilterField,
  selections: Record<string, FilterSelection>,
): boolean {
  const values = requestValues(request, field);
  const excluded = Object.entries(selections)
    .filter(([, selection]) => selection === "exclude")
    .map(([value]) => value);
  if (values.some((value) => excluded.includes(value))) return false;

  const included = Object.entries(selections)
    .filter(([, selection]) => selection === "include")
    .map(([value]) => value);
  return included.length === 0 || values.some((value) => included.includes(value));
}

export function filterRequests(
  requests: readonly Request[],
  filters: RequestFilters,
): Request[] {
  return requests.filter((request) =>
    (Object.keys(filters) as RequestFilterField[]).every((field) =>
      matchesField(request, field, filters[field]),
    ),
  );
}

export function searchRequests(
  requests: readonly Request[],
  data: Pick<AppData, "staff" | "requesters">,
  query: string,
): Request[] {
  const term = query.trim().toLocaleLowerCase();
  if (!term) return [...requests];

  const staffById = new Map(data.staff.map((person) => [person.id, person.name]));
  const requestersById = new Map(
    data.requesters.map((person) => [person.id, person.name]),
  );
  return requests.filter((request) => {
    const searchable = [
      request.id,
      request.id.replace(/^request-/i, "REQ-"),
      request.title,
      request.description,
      requestersById.get(request.requesterId) ?? "",
      ...request.assigneeIds.map((id) => staffById.get(id) ?? ""),
    ];
    return searchable.some((value) =>
      value.toLocaleLowerCase().includes(term),
    );
  });
}

export function sortRequests(
  requests: readonly Request[],
  sort: RequestSort,
): Request[] {
  const direction = sort.direction === "asc" ? 1 : -1;
  return [...requests].sort((a, b) => {
    let comparison: number;
    switch (sort.field) {
      case "urgency":
        comparison = a.urgencyScore - b.urgencyScore;
        break;
      case "title":
        comparison = a.title.localeCompare(b.title, undefined, {
          sensitivity: "base",
        });
        break;
      case "createdAt":
        comparison = Date.parse(a.createdAt) - Date.parse(b.createdAt);
        break;
      case "updatedAt":
        comparison = Date.parse(a.updatedAt) - Date.parse(b.updatedAt);
        break;
    }
    return comparison === 0
      ? a.id.localeCompare(b.id)
      : comparison * direction;
  });
}

export function queryRequests(
  requests: readonly Request[],
  data: AppData,
  options: RequestQueryOptions,
): Request[] {
  const archived = requests.filter((request) =>
    options.includeArchived ? Boolean(request.archivedAt) : !request.archivedAt,
  );
  const searched = searchRequests(archived, data, options.query);
  return sortRequests(filterRequests(searched, options.filters), options.sort);
}
