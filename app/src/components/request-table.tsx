"use client";

import { ChevronRight, Search } from "lucide-react";
import type { CSSProperties } from "react";
import { getPriority } from "@/lib/priority";
import {
  PARENT_CATEGORY_DEFINITIONS,
  type Request,
  type Staff,
  type Requester,
  type Subcategory,
} from "@/types/domain";

function displayId(id: string) {
  return id.replace(/^request-/i, "REQ-").toUpperCase();
}

function shortDate(value: string) {
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric" }).format(
    new Date(value),
  );
}

function categoryName(id: string) {
  return PARENT_CATEGORY_DEFINITIONS.find((item) => item.id === id)?.name ?? id;
}

function urgencyStyle(score: number) {
  const hue = 120 - score * 1.2;
  return {
    "--urgency-color": `hsl(${hue} 66% 39%)`,
    "--urgency-width": `${score}%`,
  } as CSSProperties;
}

function StatusBadge({ status, archived }: { status: Request["status"]; archived: boolean }) {
  return <span className={`status-badge status-${archived ? "archived" : status.toLowerCase().replaceAll(" ", "-")}`}>
    <i />{archived ? "Archived" : status}
  </span>;
}

export function RequestTable({
  requests,
  staff,
  requesters,
  subcategories,
  selectedId,
  archiveView,
  onSelect,
}: {
  requests: Request[];
  staff: Staff[];
  requesters: Requester[];
  subcategories: Subcategory[];
  selectedId: string | null;
  archiveView: boolean;
  onSelect: (requestId: string) => void;
}) {
  return <div className="table-scroll">
    <table className="request-table">
      <thead><tr><th>Request</th><th>Requester</th><th>Assignees</th><th>Status</th><th>Urgency</th><th>Priority</th><th>Created</th><th><span className="sr-only">Open details</span></th></tr></thead>
      <tbody>
        {requests.map((request) => {
          const requester = requesters.find((person) => person.id === request.requesterId);
          const priority = getPriority(request.urgencyScore);
          const orderedAssignees = request.assigneeIds.flatMap((staffId) => {
            const person = staff.find((item) => item.id === staffId);
            return person ? [person] : [];
          });
          return <tr key={request.id} className={selectedId === request.id ? "row-selected" : ""}>
            <td><button className="request-title-button" type="button" onClick={() => onSelect(request.id)}><span className="request-id">{displayId(request.id)}</span><strong>{request.title}</strong><small>{categoryName(request.categoryId)}{request.subcategoryId ? ` · ${subcategories.find((sub) => sub.id === request.subcategoryId)?.name ?? ""}` : ""}</small></button></td>
            <td><span className="person-cell"><span className="mini-avatar">{requester?.name.slice(0, 1) ?? "?"}</span>{requester?.name ?? "Unknown"}</span></td>
            <td><div className="table-assignees" aria-label={`${orderedAssignees.length} assignees`}>
              {orderedAssignees.length ? orderedAssignees.map((person, index) => (
                <span className={`assignee-chip${index === 0 ? " assignee-primary" : ""}`} key={person.id} title={`${index === 0 ? "Primary: " : ""}${person.name}`}>
                  {index === 0 && <span className="sr-only">Primary: </span>}{person.name}
                </span>
              )) : <span className="muted-copy">Unassigned</span>}
            </div></td>
            <td><StatusBadge status={request.status} archived={Boolean(request.archivedAt)} /></td>
            <td><span className="urgency-cell" style={urgencyStyle(request.urgencyScore)}>
              <span className="urgency-track"><i /></span><strong>{request.urgencyScore}</strong>
            </span></td>
            <td><span className={`priority priority-${priority.toLowerCase()}`}><i />{priority}</span></td>
            <td className="date-cell">{shortDate(request.createdAt)}</td>
            <td><button type="button" className="icon-button row-open" aria-label={`View ${request.title}`} onClick={() => onSelect(request.id)}><ChevronRight size={16} /></button></td>
          </tr>;
        })}
        {requests.length === 0 && <tr><td colSpan={8}><div className="empty-state"><Search size={20} /><strong>{archiveView ? "No archived requests found" : "No requests match"}</strong><span>{archiveView ? "Try changing the search or filters." : "Try changing your search or filters."}</span></div></td></tr>}
      </tbody>
    </table>
  </div>;
}
