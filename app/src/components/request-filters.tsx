"use client";

import { ChevronDown, Filter, RotateCcw, Search, X } from "lucide-react";
import {
  createEmptyRequestFilters,
  type FilterSelection,
  type RequestFilterField,
  type RequestFilters,
  type RequestSort,
  type RequestSortField,
} from "@/lib/request-query";
import {
  PARENT_CATEGORY_DEFINITIONS,
  type AppData,
} from "@/types/domain";

type FilterChoice = { value: string; label: string };
const FIELD_LABELS: Record<RequestFilterField, string> = {
  status: "Status",
  priority: "Priority",
  category: "Category",
  subcategory: "Subcategory",
  assignee: "Assignee",
  requester: "Requester",
};

function choicesFor(data: AppData): Record<RequestFilterField, FilterChoice[]> {
  return {
    status: ["New", "Assigned", "In Progress", "Waiting", "Completed"].map((value) => ({ value, label: value })),
    priority: ["Low", "Medium", "High", "Critical"].map((value) => ({ value, label: value })),
    category: PARENT_CATEGORY_DEFINITIONS.map(({ id, name }) => ({ value: id, label: name })),
    subcategory: data.subcategories.map(({ id, name, parentCategoryId }) => ({
      value: id,
      label: `${name} · ${PARENT_CATEGORY_DEFINITIONS.find((category) => category.id === parentCategoryId)?.name ?? parentCategoryId}`,
    })),
    assignee: data.staff.map(({ id, name }) => ({ value: id, label: name })),
    requester: data.requesters.map(({ id, name }) => ({ value: id, label: name })),
  };
}

function cycleSelection(
  current: FilterSelection | undefined,
): FilterSelection | undefined {
  if (current === undefined) return "include";
  if (current === "include") return "exclude";
  return undefined;
}

export function RequestFiltersBar({
  data,
  filters,
  onFiltersChange,
  query,
  onQueryChange,
  sort,
  onSortChange,
}: {
  data: AppData;
  filters: RequestFilters;
  onFiltersChange: (filters: RequestFilters) => void;
  query: string;
  onQueryChange: (query: string) => void;
  sort: RequestSort;
  onSortChange: (sort: RequestSort) => void;
}) {
  const choices = choicesFor(data);
  const active = (Object.keys(filters) as RequestFilterField[]).flatMap((field) =>
    Object.entries(filters[field]).map(([value, selection]) => ({
      field,
      value,
      selection,
      label: choices[field].find((item) => item.value === value)?.label ?? value,
    })),
  );
  const activeCount = active.length;
  const remove = (field: RequestFilterField, value: string) => {
    const next = { ...filters, [field]: { ...filters[field] } };
    delete next[field][value];
    onFiltersChange(next);
  };
  const update = (field: RequestFilterField, value: string) => {
    const next = { ...filters, [field]: { ...filters[field] } };
    const selection = cycleSelection(next[field][value]);
    if (selection) next[field][value] = selection;
    else delete next[field][value];
    onFiltersChange(next);
  };

  return <div className="request-query-controls">
    <div className="table-controls">
      <label className="search-box"><span className="sr-only">Search requests</span><Search size={15} aria-hidden="true" />
        <input type="search" aria-label="Search requests" placeholder="Search title, description, people…" value={query} onChange={(event) => onQueryChange(event.target.value)} />
      </label>
      <details className="filter-menu">
        <summary aria-label={`Filters${activeCount ? `, ${activeCount} active` : ""}`}><Filter size={14} /> Filters{activeCount > 0 && <span className="filter-count">{activeCount}</span>}<ChevronDown size={13} /></summary>
        <div className="filter-popover">
          <div className="filter-popover-heading"><strong>Filter requests</strong><small>Click a value to cycle: include, exclude, clear.</small></div>
          <div className="filter-groups">
            {(Object.keys(FIELD_LABELS) as RequestFilterField[]).map((field) => (
              <fieldset className="filter-group" key={field}>
                <legend>{FIELD_LABELS[field]}</legend>
                <div>
                  {choices[field].map(({ value, label }) => {
                    const selection = filters[field][value];
                    return <button type="button" key={value} className={`filter-option${selection ? ` filter-${selection}` : ""}`}
                      aria-pressed={Boolean(selection)} aria-label={`${FIELD_LABELS[field]} ${label}: ${selection ?? "neutral"}`}
                      onClick={() => update(field, value)}>
                      <span className="filter-state">{selection === "include" ? "+" : selection === "exclude" ? "−" : "·"}</span><span>{label}</span>
                    </button>;
                  })}
                </div>
              </fieldset>
            ))}
          </div>
        </div>
      </details>
      <label className="sort-control"><span>Sort</span>
        <select aria-label="Sort requests by" value={sort.field} onChange={(event) => onSortChange({ ...sort, field: event.target.value as RequestSortField })}>
          <option value="urgency">Urgency</option><option value="title">Title</option><option value="createdAt">Created</option><option value="updatedAt">Modified</option>
        </select>
      </label>
      <button type="button" className="sort-direction" aria-label={`Sort ${sort.direction === "desc" ? "descending" : "ascending"}`} onClick={() => onSortChange({ ...sort, direction: sort.direction === "desc" ? "asc" : "desc" })}>
        {sort.field === "urgency" ? (sort.direction === "desc" ? "Highest first" : "Lowest first") : (sort.direction === "asc" ? "Ascending" : "Descending")}
      </button>
    </div>
    {(active.length > 0 || query.trim()) && <div className="active-filters" aria-label="Active filters">
      {query.trim() && <button type="button" className="filter-chip" onClick={() => onQueryChange("")}><span>Search:</span> {query.trim()} <X size={12} aria-hidden="true" /></button>}
      {active.map(({ field, value, selection, label }) => <button type="button" key={`${field}-${value}`} className={`filter-chip filter-chip-${selection}`}
        aria-label={`Remove ${selection} ${FIELD_LABELS[field]} filter ${label}`} onClick={() => remove(field, value)}>
        <span>{selection === "include" ? "+" : "−"} {FIELD_LABELS[field]}:</span> {label}<X size={12} aria-hidden="true" />
      </button>)}
      <button type="button" className="filter-reset" onClick={() => { onFiltersChange(createEmptyRequestFilters()); onQueryChange(""); }}><RotateCcw size={12} /> Reset</button>
    </div>}
  </div>;
}
