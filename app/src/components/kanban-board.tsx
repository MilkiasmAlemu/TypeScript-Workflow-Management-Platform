"use client";

import { getAvailableTransitions } from "@/lib/requests";
import { getPriority } from "@/lib/priority";
import { groupRequestsByStatus, REQUEST_STATUSES } from "@/lib/kanban";
import { PARENT_CATEGORY_DEFINITIONS, type Request, type Staff, type Status, type Subcategory } from "@/types/domain";

function categoryName(id: string) {
  return PARENT_CATEGORY_DEFINITIONS.find((category) => category.id === id)?.name ?? id;
}

export function KanbanBoard({
  requests,
  staff,
  subcategories,
  selectedId,
  pending,
  onSelect,
  onStatus,
}: {
  requests: Request[];
  staff: Staff[];
  subcategories: Subcategory[];
  selectedId: string | null;
  pending: boolean;
  onSelect: (id: string) => void;
  onStatus: (request: Request, status: Status) => Promise<boolean>;
}) {
  const grouped = groupRequestsByStatus(requests);
  return <div className="kanban-board" aria-label="Requests grouped by status">
    {REQUEST_STATUSES.map((status) => <section className={`kanban-column kanban-${status.toLowerCase().replaceAll(" ", "-")}`} key={status} aria-label={`${status}, ${grouped[status].length} requests`}>
      <header className="kanban-column-heading">
        <h3>{status}</h3>
        <span className="count-pill">{grouped[status].length}</span>
      </header>
      <div className="kanban-cards">
        {grouped[status].map((request) => {
          const assignees = request.assigneeIds.flatMap((id) => {
            const person = staff.find((entry) => entry.id === id);
            return person ? [person.name] : [];
          });
          const allowed = getAvailableTransitions(request);
          return <article className={`kanban-card${selectedId === request.id ? " kanban-card-selected" : ""}`} key={request.id}>
            <button type="button" className="kanban-card-title" onClick={() => onSelect(request.id)}>
              <span>{categoryName(request.categoryId)}{request.subcategoryId ? ` · ${subcategories.find((item) => item.id === request.subcategoryId)?.name ?? ""}` : ""}</span>
              <strong>{request.title}</strong>
            </button>
            <div className="kanban-card-meta">
              <span className={`priority priority-${getPriority(request.urgencyScore).toLowerCase()}`}><i />{request.urgencyScore} · {getPriority(request.urgencyScore)}</span>
              <span className="kanban-assignees" title={assignees.join(", ") || "Unassigned"}>{assignees.length ? assignees.join(", ") : "Unassigned"}</span>
            </div>
            {allowed.length > 0 && <label className="kanban-status-control">
              <span>Move to</span>
              <select aria-label={`Change status for ${request.title}`} value={status} disabled={pending}
                onChange={(event) => void onStatus(request, event.target.value as Status)}>
                <option value={status}>{status}</option>
                {allowed.map((next) => <option value={next} key={next}>{next}</option>)}
              </select>
            </label>}
          </article>;
        })}
        {grouped[status].length === 0 && <p className="kanban-empty">No matching requests</p>}
      </div>
    </section>)}
  </div>;
}
