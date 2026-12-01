"use client";

import { Check, ChevronRight, Pencil, Search, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { getPriority } from "@/lib/priority";
import { getAvailableTransitions } from "@/lib/requests";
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
  pending,
  onSelect,
  onUrgency,
  onTitle,
  onStatus,
}: {
  requests: Request[];
  staff: Staff[];
  requesters: Requester[];
  subcategories: Subcategory[];
  selectedId: string | null;
  archiveView: boolean;
  pending: boolean;
  onSelect: (requestId: string) => void;
  onUrgency: (request: Request, urgencyScore: number) => Promise<boolean>;
  onTitle: (request: Request, title: string) => Promise<boolean>;
  onStatus: (request: Request, status: Request["status"]) => Promise<boolean>;
}) {
  return <div className="table-scroll">
    <table className="request-table">
      <thead><tr><th>Request</th><th>Requester</th><th>Assignees</th><th>Status</th><th>Urgency</th><th>Priority</th><th>Created</th><th><span className="sr-only">Open details</span></th></tr></thead>
      <tbody>
        {requests.map((request) => {
          const requester = requesters.find((person) => person.id === request.requesterId);
          const orderedAssignees = request.assigneeIds.flatMap((staffId) => {
            const person = staff.find((item) => item.id === staffId);
            return person ? [person] : [];
          });
          return <RequestTableRow key={`${request.id}:${request.title}:${request.urgencyScore}:${request.updatedAt}`} request={request} requesterName={requester?.name ?? "Unknown"}
            orderedAssignees={orderedAssignees.map((person) => person.name)}
            category={categoryName(request.categoryId)} subcategory={request.subcategoryId ? subcategories.find((sub) => sub.id === request.subcategoryId)?.name ?? "" : ""}
            selected={selectedId === request.id} pending={pending} archiveView={archiveView}
            onSelect={onSelect} onUrgency={onUrgency} onTitle={onTitle} onStatus={onStatus} />
        })}
        {requests.length === 0 && <tr><td colSpan={8}><div className="empty-state"><Search size={20} /><strong>{archiveView ? "No archived requests found" : "No requests match"}</strong><span>{archiveView ? "Try changing the search or filters." : "Try changing your search or filters."}</span></div></td></tr>}
      </tbody>
    </table>
  </div>;
}

function RequestTableRow({
  request,
  requesterName,
  orderedAssignees,
  category,
  subcategory,
  selected,
  pending,
  archiveView,
  onSelect,
  onUrgency,
  onTitle,
  onStatus,
}: {
  request: Request;
  requesterName: string;
  orderedAssignees: string[];
  category: string;
  subcategory: string;
  selected: boolean;
  pending: boolean;
  archiveView: boolean;
  onSelect: (requestId: string) => void;
  onUrgency: (request: Request, urgencyScore: number) => Promise<boolean>;
  onTitle: (request: Request, title: string) => Promise<boolean>;
  onStatus: (request: Request, status: Request["status"]) => Promise<boolean>;
}) {
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(request.title);
  const [urgencyDraft, setUrgencyDraft] = useState(String(request.urgencyScore));
  const [urgencyError, setUrgencyError] = useState("");
  const priority = getPriority(request.urgencyScore);
  const saveTitle = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (await onTitle(request, titleDraft)) setEditingTitle(false);
  };
  const commitUrgency = async () => {
    if (urgencyDraft.trim() === String(request.urgencyScore)) return;
    if (urgencyDraft.trim() === "") {
      setUrgencyError("Use a score from 0 to 100.");
      return;
    }
    const value = Number(urgencyDraft);
    if (!Number.isFinite(value) || value < 0 || value > 100) {
      setUrgencyError("Use a score from 0 to 100.");
      return;
    }
    if (await onUrgency(request, value)) {
      setUrgencyDraft(String(value));
      setUrgencyError("");
    }
  };
  const statusOptions = getAvailableTransitions(request);

  return <tr className={selected ? "row-selected" : ""}>
    <td>
      <div className="inline-title-cell">
        {editingTitle
          ? <form className="inline-title-form" onSubmit={(event) => void saveTitle(event)}>
              <input aria-label={`Edit title for ${request.title}`} value={titleDraft} maxLength={160} autoFocus disabled={pending}
                onChange={(event) => setTitleDraft(event.target.value)} />
              <button type="submit" className="icon-button" aria-label="Save title" disabled={pending}><Check size={14} /></button>
              <button type="button" className="icon-button" aria-label="Cancel title edit" onClick={() => { setEditingTitle(false); setTitleDraft(request.title); }}><X size={14} /></button>
            </form>
          : <button className="request-title-button" type="button" onClick={() => onSelect(request.id)}>
              <span className="request-id">{displayId(request.id)}</span><strong>{request.title}</strong>
              <small>{category}{subcategory ? ` · ${subcategory}` : ""}</small>
            </button>}
        {!editingTitle && !archiveView && <button type="button" className="inline-edit-button" aria-label={`Edit title for ${request.title}`} disabled={pending}
          onClick={() => { setTitleDraft(request.title); setEditingTitle(true); }}><Pencil size={12} /></button>}
      </div>
    </td>
    <td><span className="person-cell"><span className="mini-avatar">{requesterName.slice(0, 1)}</span>{requesterName}</span></td>
    <td><div className="table-assignees" aria-label={`${orderedAssignees.length} assignees`}>
      {orderedAssignees.length ? orderedAssignees.map((name, index) => (
        <span className={`assignee-chip${index === 0 ? " assignee-primary" : ""}`} key={`${request.id}-${name}`} title={`${index === 0 ? "Primary: " : ""}${name}`}>
          {index === 0 && <span className="sr-only">Primary: </span>}{name}
        </span>
      )) : <span className="muted-copy">Unassigned</span>}
    </div></td>
    <td>{!archiveView && statusOptions.length > 0
      ? <select className="inline-status-select" aria-label={`Change status for ${request.title}`} value={request.status} disabled={pending}
          onChange={(event) => void onStatus(request, event.target.value as Request["status"])}>
          <option value={request.status}>{request.status}</option>
          {statusOptions.map((status) => <option key={status} value={status}>{status}</option>)}
        </select>
      : <StatusBadge status={request.status} archived={Boolean(request.archivedAt)} />}</td>
    <td><label className="inline-urgency" aria-label={`Urgency score for ${request.title}`}>
      <input type="number" min="0" max="100" step="0.1" value={urgencyDraft} disabled={archiveView || pending}
        aria-invalid={Boolean(urgencyError)} onChange={(event) => { setUrgencyDraft(event.target.value); setUrgencyError(""); }}
        onBlur={() => void commitUrgency()} onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} />
      {urgencyError && <span className="inline-field-error" role="alert">{urgencyError}</span>}
    </label></td>
    <td><span className={`priority priority-${priority.toLowerCase()}`}><i />{priority}</span></td>
    <td className="date-cell">{shortDate(request.createdAt)}</td>
    <td><button type="button" className="icon-button row-open" aria-label={`View ${request.title}`} onClick={() => onSelect(request.id)}><ChevronRight size={16} /></button></td>
  </tr>;
}
