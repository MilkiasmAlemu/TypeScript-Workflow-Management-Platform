"use client";

import {
  Archive,
  ArrowDown,
  ArrowUp,
  ChartColumn,
  Check,
  ChevronRight,
  CircleAlert,
  FilePlus2,
  FolderKanban,
  History,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Plus,
  RotateCcw,
  Settings,
  Table2,
  Columns3,
  Trash2,
  UserRound,
  UsersRound,
  X,
} from "lucide-react";
import {
  useMemo,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { useWorkflow } from "@/hooks/use-workflow";
import { getAvailableTransitions } from "@/lib/requests";
import { getPriority } from "@/lib/priority";
import {
  RequestFiltersBar,
} from "@/components/request-filters";
import { RequestTable } from "@/components/request-table";
import { KanbanBoard } from "@/components/kanban-board";
import { AnalyticsDashboard } from "@/components/analytics-dashboard";
import { BackupPanel } from "@/components/backup-panel";
import { ActivityTimeline } from "@/components/activity-timeline";
import { SavedViewsControl } from "@/components/saved-views-control";
import { AppearanceControl } from "@/components/appearance-control";
import {
  createEmptyRequestFilters,
  queryRequests,
  type RequestFilters,
  type RequestSort,
} from "@/lib/request-query";
import {
  PARENT_CATEGORY_DEFINITIONS,
  type ParentCategoryId,
  type Request,
  type Status,
} from "@/types/domain";
import type { OperationCommand } from "@/lib/api-operations";
import type { RequestViewState } from "@/lib/saved-views";

type View = "requests" | "staff" | "requesters" | "categories" | "archive" | "analytics" | "settings";
type RequestDraft = {
  title: string;
  description: string;
  requesterId: string;
  categoryId: ParentCategoryId;
  subcategoryId: string;
  urgencyScore: string;
  assigneeIds: string[];
};
type DirectoryDraft = { name: string; email: string };
type ConfirmAction = { title: string; message: string; run: () => Promise<boolean> };

const EMPTY_REQUEST: RequestDraft = {
  title: "",
  description: "",
  requesterId: "",
  categoryId: "category-hardware",
  subcategoryId: "",
  urgencyScore: "0",
  assigneeIds: [],
};

function dateLabel(value: string) {
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(value));
}

function categoryName(id: string) {
  return PARENT_CATEGORY_DEFINITIONS.find((item) => item.id === id)?.name ?? id;
}

function requestLabel(id: string) {
  return id.replace(/^request-/i, "REQ-").toUpperCase();
}

function fieldClass(error?: string) {
  return `field${error ? " field-invalid" : ""}`;
}

function Modal({
  title,
  description,
  onClose,
  children,
}: {
  title: string;
  description?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const workflow = useWorkflow();
  return (
    <div className="modal-backdrop" role="presentation" onKeyDown={(event) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
      }
    }} onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <div className="modal-heading">
          <div>
            <h2 id="modal-title">{title}</h2>
            {description && <p>{description}</p>}
          </div>
          <button type="button" className="icon-button" aria-label="Close dialog" onClick={onClose}>
            <X size={18} />
          </button>
        </div>
        {workflow.operationError && <div className="alert alert-error" role="alert">
          <CircleAlert size={16} /><span>{workflow.operationError}</span>
          <button type="button" className="icon-button" aria-label="Dismiss error" onClick={workflow.dismissOperationError}><X size={15} /></button>
        </div>}
        {children}
      </section>
    </div>
  );
}

function RequestForm({
  initial,
  request,
  requesterOptions,
  staffOptions,
  subcategories,
  onCancel,
  onSubmit,
}: {
  initial: RequestDraft;
  request: Request | null;
  requesterOptions: { id: string; name: string; inactive?: boolean }[];
  staffOptions: { id: string; name: string; inactive?: boolean }[];
  subcategories: { id: string; name: string; parentCategoryId: ParentCategoryId }[];
  onCancel: () => void;
  onSubmit: (draft: RequestDraft) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const validate = () => {
    const next: Record<string, string> = {};
    if (!draft.title.trim()) next.title = "Enter a request title.";
    if (!draft.description.trim()) next.description = "Add a short description.";
    if (!draft.requesterId) next.requesterId = "Choose a requester.";
    if (
      request &&
      request.status !== "New" &&
      !(request.status === "Assigned" && draft.assigneeIds.length === 0) &&
      draft.assigneeIds.length === 0
    ) {
      next.assigneeIds = "This workflow status requires at least one assignee.";
    }
    if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(draft.urgencyScore) ||
      Number(draft.urgencyScore) < 0 || Number(draft.urgencyScore) > 100) {
      next.urgencyScore = "Enter a score from 0 to 100.";
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };
  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (validate()) onSubmit(draft);
  };
  const set = (key: keyof RequestDraft, value: string) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: "" }));
  };
  const toggleAssignee = (staffId: string) => {
    setDraft((current) => ({
      ...current,
      assigneeIds: current.assigneeIds.includes(staffId)
        ? current.assigneeIds.filter((id) => id !== staffId)
        : [...current.assigneeIds, staffId],
    }));
  };
  const moveAssignee = (staffId: string, direction: -1 | 1) => {
    setDraft((current) => {
      const currentIndex = current.assigneeIds.indexOf(staffId);
      const nextIndex = currentIndex + direction;
      if (currentIndex < 0 || nextIndex < 0 || nextIndex >= current.assigneeIds.length) {
        return current;
      }
      const assigneeIds = [...current.assigneeIds];
      [assigneeIds[currentIndex], assigneeIds[nextIndex]] = [
        assigneeIds[nextIndex],
        assigneeIds[currentIndex],
      ];
      return { ...current, assigneeIds };
    });
  };

  return (
    <Modal title={request ? "Edit request" : "Create a request"}
      description={request ? "Update the request details below." : "Share the details so the right team can get started."}
      onClose={onCancel}>
    <form className="form-stack" onSubmit={handleSubmit} noValidate>
      <label className="form-control">
        <span>Title <b aria-hidden="true">*</b></span>
        <input autoFocus className={fieldClass(errors.title)} value={draft.title} maxLength={160}
          aria-invalid={Boolean(errors.title)} aria-describedby={errors.title ? "title-error" : undefined}
          onChange={(event) => set("title", event.target.value)} />
        {errors.title && <small className="field-error" id="title-error">{errors.title}</small>}
      </label>
      <label className="form-control">
        <span>Description <b aria-hidden="true">*</b></span>
        <textarea className={fieldClass(errors.description)} rows={4} value={draft.description}
          aria-invalid={Boolean(errors.description)} aria-describedby={errors.description ? "description-error" : undefined}
          onChange={(event) => set("description", event.target.value)} />
        {errors.description && <small className="field-error" id="description-error">{errors.description}</small>}
      </label>
      <div className="form-grid">
        <label className="form-control">
          <span>Requester <b aria-hidden="true">*</b></span>
          <select className={fieldClass(errors.requesterId)} value={draft.requesterId}
            aria-invalid={Boolean(errors.requesterId)} onChange={(event) => set("requesterId", event.target.value)}>
            <option value="">Select a requester</option>
            {requesterOptions.map((person) => <option key={person.id} value={person.id}>{person.name}{person.inactive ? " (inactive)" : ""}</option>)}
          </select>
          {errors.requesterId && <small className="field-error">{errors.requesterId}</small>}
        </label>
        <label className="form-control">
          <span>Urgency score <b aria-hidden="true">*</b></span>
          <input type="number" min="0" max="100" step="0.1" className={fieldClass(errors.urgencyScore)}
            value={draft.urgencyScore} aria-invalid={Boolean(errors.urgencyScore)}
            onChange={(event) => set("urgencyScore", event.target.value)} />
          {errors.urgencyScore && <small className="field-error">{errors.urgencyScore}</small>}
        </label>
      </div>
      <label className="form-control urgency-slider-control">
        <span>Urgency level</span>
        <input aria-label="Urgency level slider" type="range" min="0" max="100" step="0.1"
          value={Number(draft.urgencyScore) || 0}
          onChange={(event) => set("urgencyScore", event.target.value)} />
      </label>
      <div className="form-grid">
        <label className="form-control">
          <span>Category</span>
          <select className="field" value={draft.categoryId} onChange={(event) => {
            set("categoryId", event.target.value);
            set("subcategoryId", "");
          }}>
            {PARENT_CATEGORY_DEFINITIONS.map((category) =>
              <option key={category.id} value={category.id}>{category.name}</option>)}
          </select>
        </label>
        <label className="form-control">
          <span>Subcategory</span>
          <select className="field" value={draft.subcategoryId} onChange={(event) => set("subcategoryId", event.target.value)}>
            <option value="">No subcategory</option>
            {subcategories.filter((subcategory) => subcategory.parentCategoryId === draft.categoryId).map((subcategory) => <option key={subcategory.id} value={subcategory.id}>{subcategory.name}</option>)}
          </select>
        </label>
      </div>
      <fieldset className="assignee-picker">
        <legend>Assignees <small>First selected is primary</small></legend>
        <div className="assignee-picker-list">
          {staffOptions.map((person) => {
            const index = draft.assigneeIds.indexOf(person.id);
            return (
              <div className="assignee-picker-row" key={person.id}>
                <label>
                  <input type="checkbox" checked={index >= 0}
                    disabled={person.inactive && index < 0}
                    onChange={() => toggleAssignee(person.id)} />
                  <span>{person.name}{person.inactive ? " (inactive)" : ""}</span>
                  {index >= 0 && <small>{index === 0 ? "Primary" : `#${index + 1}`}</small>}
                </label>
                {index >= 0 && <span className="assignee-picker-actions">
                  <button type="button" className="icon-button" aria-label={`Move ${person.name} up`}
                    disabled={index === 0} onClick={() => moveAssignee(person.id, -1)}><ArrowUp size={13} /></button>
                  <button type="button" className="icon-button" aria-label={`Move ${person.name} down`}
                    disabled={index === draft.assigneeIds.length - 1}
                    onClick={() => moveAssignee(person.id, 1)}><ArrowDown size={13} /></button>
                </span>}
              </div>
            );
          })}
          {staffOptions.length === 0 && <small className="muted-copy">Add active staff before assigning a request.</small>}
        </div>
            {errors.assigneeIds && <small className="field-error">{errors.assigneeIds}</small>}
          </fieldset>
      <div className="modal-actions">
        <button type="button" className="button button-quiet" onClick={onCancel}>Cancel</button>
        <button type="submit" className="button button-primary">{request ? "Save changes" : "Create request"}</button>
      </div>
    </form>
    </Modal>
  );
}

function DirectoryForm({
  title,
  entry,
  existingEmails,
  onCancel,
  onSave,
}: {
  title: string;
  entry: DirectoryDraft | null;
  existingEmails: string[];
  onCancel: () => void;
  onSave: (draft: DirectoryDraft) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState(entry ?? { name: "", email: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (!draft.name.trim()) next.name = "Enter a name.";
    if (!draft.email.trim()) next.email = "Enter an email address.";
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.email.trim())) next.email = "Enter a valid email address.";
    else if (existingEmails.some((email) => email.toLowerCase() === draft.email.trim().toLowerCase())) next.email = "This email address is already in use.";
    setErrors(next);
    if (!Object.keys(next).length) onSave(draft);
  };
  return (
    <Modal title={title} onClose={onCancel}>
      <form className="form-stack" onSubmit={submit} noValidate>
        <label className="form-control">
          <span>Full name <b aria-hidden="true">*</b></span>
          <input autoFocus className={fieldClass(errors.name)} value={draft.name} maxLength={100}
            aria-invalid={Boolean(errors.name)} onChange={(event) => {
              setDraft((current) => ({ ...current, name: event.target.value }));
              setErrors((current) => ({ ...current, name: "" }));
            }} />
          {errors.name && <small className="field-error">{errors.name}</small>}
        </label>
        <label className="form-control">
          <span>Email <b aria-hidden="true">*</b></span>
          <input type="email" className={fieldClass(errors.email)} value={draft.email} maxLength={254}
            aria-invalid={Boolean(errors.email)} onChange={(event) => {
              setDraft((current) => ({ ...current, email: event.target.value }));
              setErrors((current) => ({ ...current, email: "" }));
            }} />
          {errors.email && <small className="field-error">{errors.email}</small>}
        </label>
        <div className="modal-actions">
          <button type="button" className="button button-quiet" onClick={onCancel}>Cancel</button>
          <button type="submit" className="button button-primary">{entry ? "Save changes" : "Add person"}</button>
        </div>
      </form>
    </Modal>
  );
}

export default function Home() {
  const workflow = useWorkflow();
  const data = workflow.data;
  const [view, setView] = useState<View>("requests");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<RequestFilters>(createEmptyRequestFilters);
  const [sort, setSort] = useState<RequestSort>({ field: "urgency", direction: "desc" });
  const [requestDisplay, setRequestDisplay] = useState<"table" | "board">("table");
  const [actorId, setActorId] = useState("");
  const [requestDialog, setRequestDialog] = useState<Request | "new" | null>(null);
  const [directoryDialog, setDirectoryDialog] = useState<{
    kind: "staff" | "requesters";
    id: string | null;
  } | null>(null);
  const [subcategoryDialog, setSubcategoryDialog] = useState<{
    id: string | null;
    name: string;
    categoryId: ParentCategoryId;
  } | null>(null);
  const [subcategoryError, setSubcategoryError] = useState("");
  const [confirm, setConfirm] = useState<ConfirmAction | null>(null);
  const [note, setNote] = useState("");
  const [reopenReason, setReopenReason] = useState("");
  const [completionReason, setCompletionReason] = useState("");
  const [requesterHistoryId, setRequesterHistoryId] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<ParentCategoryId>("category-hardware");

  const activeStaff = data?.staff.filter((person) => person.isActive) ?? [];
  const activeRequesters = data?.requesters.filter((person) => person.isActive) ?? [];
  const selectedRequest = data?.requests.find((request) => request.id === selectedId) ?? null;
  const visibleRequests = useMemo(() => {
    if (!data) return [];
    return queryRequests(data.requests, data, {
      query,
      filters,
      sort,
      includeArchived: view === "archive",
    });
  }, [data, filters, query, sort, view]);

  const run = (command: OperationCommand) => workflow.run(command);
  const actor = actorId || undefined;
  const startRequest = (request: Request | "new") => setRequestDialog(request);
  const requestDraft = (request: Request | null): RequestDraft => request ? ({
    title: request.title,
    description: request.description,
    requesterId: request.requesterId,
    categoryId: request.categoryId,
    subcategoryId: request.subcategoryId ?? "",
    urgencyScore: String(request.urgencyScore),
    assigneeIds: [...request.assigneeIds],
  }) : EMPTY_REQUEST;

  if (!data) {
    return (
      <main className="loading-screen" aria-live="polite">
        <div className="loading-mark"><FolderKanban size={21} /></div>
        <p>{workflow.status === "error" ? "Workspace could not be opened" : "Opening your workspace…"}</p>
        {workflow.error && <p className="inline-error" role="alert">{workflow.error}</p>}
      </main>
    );
  }

  const directoryEntries = view === "staff" ? data.staff : data.requesters;
  const activeTab = (next: View) => {
    setView(next);
    setSelectedId(null);
    setQuery("");
  };
  const doStatusChange = (request: Request, status: Status): Promise<boolean> => {
    if (status === "Completed") {
      return run({ type: "completeRequest", requestId: request.id, actorStaffId: actor });
    }
    return run({ type: "transitionRequest", requestId: request.id, status, actorStaffId: actor });
  };
  const saveRequest = async (draft: RequestDraft, request: Request | null): Promise<boolean> => {
    const urgencyScore = Number(draft.urgencyScore);
    const requestInput = {
      title: draft.title,
      description: draft.description,
      requesterId: draft.requesterId,
      categoryId: draft.categoryId,
      ...(draft.subcategoryId ? { subcategoryId: draft.subcategoryId } : {}),
      urgencyScore,
      actorStaffId: actor,
    };
    let command: OperationCommand;
    if (request) {
      const commands: OperationCommand[] = [{
        type: "editRequest",
        requestId: request.id,
        input: {
          title: draft.title,
          description: draft.description,
          ...(draft.requesterId === request.requesterId ? {} : { requesterId: draft.requesterId }),
          categoryId: draft.categoryId,
          subcategoryId: draft.subcategoryId || null,
          urgencyScore,
          actorStaffId: actor,
        },
      }];
      for (const staffId of draft.assigneeIds) {
        if (!request.assigneeIds.includes(staffId)) {
          commands.push({ type: "assignStaff", requestId: request.id, staffId, actorStaffId: actor });
        }
      }
      for (const staffId of request.assigneeIds) {
        if (!draft.assigneeIds.includes(staffId)) {
          commands.push({ type: "unassignStaff", requestId: request.id, staffId, actorStaffId: actor });
        }
      }
      if (draft.assigneeIds.length > 0) {
        commands.push({ type: "reorderAssignees", requestId: request.id, staffIds: draft.assigneeIds, actorStaffId: actor });
      }
      command = { type: "batch", commands };
    } else {
      command = { type: "createRequestWithAssignees", input: requestInput, staffIds: draft.assigneeIds };
    }
    const succeeded = await run(command);
    if (succeeded) setRequestDialog(null);
    return succeeded;
  };

  const nav: { id: View; label: string; icon: typeof FilePlus2 }[] = [
    { id: "requests", label: "Requests", icon: FilePlus2 },
    { id: "archive", label: "Archive", icon: Archive },
    { id: "staff", label: "Staff", icon: UsersRound },
    { id: "requesters", label: "Requesters", icon: UserRound },
    { id: "categories", label: "Categories", icon: FolderKanban },
    { id: "analytics", label: "Analytics", icon: ChartColumn },
    { id: "settings", label: "Settings & Backup", icon: Settings },
  ];

  return (
    <main className={`app-shell${sidebarCollapsed ? " sidebar-is-collapsed" : ""}`}>
      <aside className="sidebar" aria-label="Primary">
        <a className="brand" href="#" aria-label="Service Desk home" onClick={(event) => { event.preventDefault(); activeTab("requests"); }}>
          <span className="brand-mark"><FolderKanban size={19} /></span>
          <span><strong>Service Desk</strong><small>CSC461 · Fall 2026</small></span>
        </a>
        <div className="sidebar-label">WORKSPACE</div>
        <nav className="main-nav" aria-label="Workspace navigation">
          {nav.map(({ id, label, icon: Icon }) => (
            <button type="button" key={id} className={`nav-item${view === id ? " nav-active" : ""}`}
              aria-current={view === id ? "page" : undefined} onClick={() => activeTab(id)}>
              <Icon size={17} strokeWidth={1.8} /><span>{label}</span>
              {id === "requests" && <span className="nav-count">{data.requests.filter((item) => !item.archivedAt).length}</span>}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <span className="workspace-avatar">SD</span>
          <span><strong>Service team</strong><small>Local workspace</small></span>
        </div>
      </aside>

      <section className="main-area">
        <header className="topbar">
          <div className="topbar-leading">
            <button type="button" className="icon-button sidebar-toggle"
              aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              aria-expanded={!sidebarCollapsed}
              onClick={() => setSidebarCollapsed((collapsed) => !collapsed)}>
              {sidebarCollapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
            </button>
            <div className="breadcrumbs"><span>Workspace</span><ChevronRight size={14} /><strong>{nav.find((item) => item.id === view)?.label}</strong></div>
          </div>
          <div className="mode-indicator" role="status">{workflow.mode === "database" ? "PostgreSQL" : "Browser storage"}{workflow.pending ? " · Saving…" : ""}</div>
          <AppearanceControl />
          <label className="actor-select">
            <span>Acting as</span>
            <select aria-label="Select acting staff member" value={actorId} onChange={(event) => setActorId(event.target.value)}>
              <option value="">Workspace admin</option>
              {activeStaff.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
            </select>
          </label>
        </header>

        <div className="content-area">
          {workflow.operationError && (
            <div className="alert alert-error" role="alert"><CircleAlert size={17} /><span>{workflow.operationError}</span>
              {workflow.conflict && <button type="button" className="button button-quiet button-small" disabled={workflow.pending} onClick={() => void workflow.reload()}>Reload workspace</button>}
              <button type="button" className="icon-button" aria-label="Dismiss error" onClick={workflow.dismissOperationError}><X size={16} /></button>
            </div>
          )}
          {(view === "requests" || view === "archive") && (
            <div className={`request-layout${selectedRequest ? " has-detail" : ""}`}>
              <section className="requests-main">
                <div className="page-heading">
                  <div><p className="eyebrow">{view === "archive" ? "HISTORY" : "OVERVIEW"}</p><h1>{view === "archive" ? "Archived requests" : "Service requests"}</h1>
                    <p className="page-subtitle">{view === "archive" ? "Restore requests or review their history." : "Track, assign, and resolve incoming work."}</p></div>
                  {view === "requests" && <button className="button button-primary" type="button" onClick={() => startRequest("new")}><Plus size={17} /> New request</button>}
                </div>
                <div className="summary-row">
                  <div className="summary-card"><span>Open requests</span><strong>{data.requests.filter((r) => !r.archivedAt && r.status !== "Completed").length}</strong><small><span className="summary-dot dot-blue" />Active workload</small></div>
                  <div className="summary-card"><span>In progress</span><strong>{data.requests.filter((r) => !r.archivedAt && r.status === "In Progress").length}</strong><small><span className="summary-dot dot-violet" />Being worked on</small></div>
                  <div className="summary-card"><span>Completed</span><strong>{data.requests.filter((r) => !r.archivedAt && r.status === "Completed").length}</strong><small><span className="summary-dot dot-green" />Ready to review</small></div>
                </div>
                <section className="panel request-table-panel">
                  <div className="table-toolbar">
                    <div className="table-heading-controls">
                      <div className="table-title"><h2>{view === "archive" ? "Archived requests" : "All requests"}</h2><span className="count-pill">{visibleRequests.length}</span></div>
                      {view === "requests" && <div className="request-display-selector" role="group" aria-label="Request display">
                        <button type="button" className={requestDisplay === "table" ? "display-selected" : ""} aria-pressed={requestDisplay === "table"} onClick={() => setRequestDisplay("table")}><Table2 size={14} /> Table</button>
                        <button type="button" className={requestDisplay === "board" ? "display-selected" : ""} aria-pressed={requestDisplay === "board"} onClick={() => setRequestDisplay("board")}><Columns3 size={14} /> Board</button>
                      </div>}
                    </div>
                    <RequestFiltersBar data={data} filters={filters} onFiltersChange={setFilters}
                      query={query} onQueryChange={setQuery} sort={sort} onSortChange={setSort} />
                    {view === "requests" && <SavedViewsControl current={{ query, filters, sort }}
                      onApply={(saved: RequestViewState) => { setQuery(saved.query); setFilters(saved.filters); setSort(saved.sort); }} />}
                  </div>
                  {view === "requests" && requestDisplay === "board"
                    ? <KanbanBoard requests={visibleRequests} staff={data.staff} subcategories={data.subcategories}
                        selectedId={selectedId} pending={workflow.pending} onSelect={setSelectedId} onStatus={doStatusChange} />
                    : <RequestTable requests={visibleRequests} staff={data.staff} requesters={data.requesters}
                        subcategories={data.subcategories} selectedId={selectedId}
                        archiveView={view === "archive"} pending={workflow.pending} onSelect={setSelectedId}
                        onUrgency={(request, urgencyScore) => run({ type: "editRequest", requestId: request.id, input: { urgencyScore, actorStaffId: actor } })}
                        onTitle={(request, title) => run({ type: "editRequest", requestId: request.id, input: { title: title.trim(), actorStaffId: actor } })}
                        onStatus={doStatusChange} />}
                </section>
              </section>
              {selectedRequest && (
                <RequestDetail request={selectedRequest} data={data} actorId={actor}
                  onClose={() => setSelectedId(null)}
                  onEdit={() => startRequest(selectedRequest)}
                  onStatus={(status) => doStatusChange(selectedRequest, status)}
                  onAssign={(staffId) => run({ type: "assignStaff", requestId: selectedRequest.id, staffId, actorStaffId: actor })}
                  onUnassign={(staffId) => run({ type: "unassignStaff", requestId: selectedRequest.id, staffId, actorStaffId: actor })}
                  onReorder={(ids) => run({ type: "reorderAssignees", requestId: selectedRequest.id, staffIds: ids, actorStaffId: actor })}
                  onNote={(message) => run({ type: "addProgressNote", requestId: selectedRequest.id, note: message, actorStaffId: actor })}
                  note={note} setNote={setNote}
                  completionReason={completionReason} setCompletionReason={setCompletionReason}
                  onComplete={() => run({ type: "batch", commands: [
                    { type: "addProgressNote", requestId: selectedRequest.id, note: `Completion note: ${completionReason.trim()}`, actorStaffId: actor },
                    { type: "completeRequest", requestId: selectedRequest.id, actorStaffId: actor },
                  ] })}
                  reopenReason={reopenReason} setReopenReason={setReopenReason}
                  onReopen={() => run({ type: "reopenRequest", requestId: selectedRequest.id, reason: reopenReason.trim(), actorStaffId: actor })}
                  onArchive={() => setConfirm({ title: "Archive request?", message: "This request will be hidden from the active list. You can restore it later.", run: () => run({ type: "archiveRequest", requestId: selectedRequest.id, actorStaffId: actor }) })}
                  onRestore={() => setConfirm({ title: "Restore request?", message: "This request will return to the active request list.", run: () => run({ type: "restoreRequest", requestId: selectedRequest.id, actorStaffId: actor }) })}
                  onDelete={() => setConfirm({ title: "Delete request permanently?", message: "This removes the request and its activity history. This action cannot be undone.", run: async () => {
                    const succeeded = await run({ type: "deleteRequest", requestId: selectedRequest.id });
                    if (succeeded) setSelectedId(null);
                    return succeeded;
                  } })}
                />
              )}
            </div>
          )}

          {view === "analytics" && <AnalyticsDashboard data={data} />}
          {view === "settings" && <BackupPanel data={data} onRestore={workflow.restoreData} onExport={workflow.exportBackup} mode={workflow.mode} pending={workflow.pending} />}

          {(view === "staff" || view === "requesters") && (
            <section className="directory-page">
              <div className="page-heading">
                <div><p className="eyebrow">DIRECTORY</p><h1>{view === "staff" ? "Staff members" : "Requesters"}</h1>
                  <p className="page-subtitle">{view === "staff" ? "Manage the people who work on requests." : "Keep requester contact details and request history in one place."}</p></div>
                <button className="button button-primary" type="button" onClick={() => setDirectoryDialog({ kind: view, id: null })}><Plus size={17} /> Add {view === "staff" ? "staff" : "requester"}</button>
              </div>
              <div className="directory-columns">
                <section className="panel directory-panel">
                  <div className="panel-heading"><div><h2>{view === "staff" ? "Staff directory" : "Requester directory"}</h2><p>{directoryEntries.length} people · {directoryEntries.filter((item) => item.isActive).length} active</p></div></div>
                  <div className="directory-list">
                    {directoryEntries.map((person) => {
                      const chosen = view === "requesters" && requesterHistoryId === person.id;
                      return <article className={`directory-entry${chosen ? " directory-entry-selected" : ""}`} key={person.id}>
                        <span className={`person-avatar${person.isActive ? "" : " avatar-inactive"}`}>{person.name.split(/\s+/).map((part) => part[0]).slice(0, 2).join("").toUpperCase()}</span>
                        <div className="directory-person"><strong>{person.name}</strong><span>{person.email}</span><small className={person.isActive ? "active-text" : "inactive-text"}>{person.isActive ? "Active" : "Inactive"}</small></div>
                        <div className="entry-actions">
                          {view === "requesters" && <button className="button button-quiet button-small" type="button" onClick={() => setRequesterHistoryId(chosen ? null : person.id)}><History size={14} /> History</button>}
                          <button className="icon-button" type="button" aria-label={`Edit ${person.name}`} onClick={() => setDirectoryDialog({ kind: view, id: person.id })}><Pencil size={15} /></button>
                          <button className="button button-quiet button-small" type="button" disabled={workflow.pending} onClick={() => {
                            const command: OperationCommand = view === "staff"
                              ? person.isActive
                                ? { type: "deactivateStaff", staffId: person.id }
                                : { type: "activateStaff", staffId: person.id }
                              : person.isActive
                                ? { type: "deactivateRequester", requesterId: person.id }
                                : { type: "activateRequester", requesterId: person.id };
                            void run(command);
                          }}>{person.isActive ? "Deactivate" : "Activate"}</button>
                        </div>
                      </article>;
                    })}
                    {directoryEntries.length === 0 && <div className="empty-state"><UsersRound size={20} /><strong>No directory entries</strong><span>Add someone to get started.</span></div>}
                  </div>
                </section>
                {view === "requesters" && requesterHistoryId && (() => {
                  const requester = data.requesters.find((item) => item.id === requesterHistoryId);
                  const history = data.requests.filter((request) => request.requesterId === requesterHistoryId)
                    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
                  return <section className="panel history-panel"><div className="panel-heading"><div><h2>Request history</h2><p>{requester?.name}</p></div><button className="icon-button" type="button" aria-label="Close requester history" onClick={() => setRequesterHistoryId(null)}><X size={16} /></button></div>
                    {history.length ? history.map((request) => <button className="history-request" type="button" key={request.id} onClick={() => { activeTab("requests"); setSelectedId(request.id); }}><span className="request-id">{request.id.slice(0, 8).toUpperCase()}</span><strong>{request.title}</strong><StatusBadge status={request.status} archived={Boolean(request.archivedAt)} /><small>{dateLabel(request.createdAt)}</small></button>) : <div className="empty-state"><History size={20} /><strong>No requests yet</strong><span>Requests submitted by this person appear here.</span></div>}
                  </section>;
                })()}
              </div>
            </section>
          )}

          {view === "categories" && (
            <section className="directory-page">
              <div className="page-heading"><div><p className="eyebrow">ORGANIZATION</p><h1>Categories</h1><p className="page-subtitle">Maintain the subcategories used to classify requests.</p></div></div>
              <div className="category-layout">
                <section className="panel category-nav-panel"><div className="panel-heading"><div><h2>Parent categories</h2><p>Choose a category to manage its subcategories.</p></div></div>
                  <div className="category-list">{PARENT_CATEGORY_DEFINITIONS.map((category) => <button type="button" key={category.id} className={`category-choice${categoryFilter === category.id ? " category-choice-active" : ""}`} onClick={() => setCategoryFilter(category.id)}><FolderKanban size={16} /><span>{category.name}</span><span className="count-pill">{data.subcategories.filter((item) => item.parentCategoryId === category.id).length}</span></button>)}</div>
                </section>
                <section className="panel category-detail-panel">
                  <div className="panel-heading"><div><h2>{categoryName(categoryFilter)} subcategories</h2><p>Subcategories help route and report on incoming requests.</p></div><button type="button" className="button button-primary button-small" onClick={() => { setSubcategoryError(""); setSubcategoryDialog({ id: null, name: "", categoryId: categoryFilter }); }}><Plus size={15} /> Add subcategory</button></div>
                  <div className="subcategory-list">{data.subcategories.filter((item) => item.parentCategoryId === categoryFilter).map((subcategory) => {
                    const used = data.requests.some((request) => request.subcategoryId === subcategory.id);
                    return <article className="subcategory-row" key={subcategory.id}><span className="subcategory-icon"><FolderKanban size={16} /></span><div><strong>{subcategory.name}</strong><small>{used ? "Used by existing requests" : "No requests yet"}</small></div><div className="entry-actions"><button type="button" className="icon-button" aria-label={`Edit ${subcategory.name}`} onClick={() => { setSubcategoryError(""); setSubcategoryDialog({ id: subcategory.id, name: subcategory.name, categoryId: subcategory.parentCategoryId }); }}><Pencil size={15} /></button><button type="button" className="icon-button danger-hover" aria-label={used ? `${subcategory.name} is in use and cannot be deleted` : `Delete ${subcategory.name}`} disabled={used || workflow.pending} onClick={() => setConfirm({ title: "Delete subcategory?", message: "This removes the subcategory from the directory.", run: () => run({ type: "deleteSubcategory", subcategoryId: subcategory.id }) })}><Trash2 size={15} /></button></div></article>;
                  })}
                    {data.subcategories.filter((item) => item.parentCategoryId === categoryFilter).length === 0 && <div className="empty-state"><FolderKanban size={20} /><strong>No subcategories yet</strong><span>Add a subcategory for this parent category.</span></div>}
                  </div>
                </section>
              </div>
            </section>
          )}
        </div>
      </section>

      {requestDialog && <RequestForm key={requestDialog === "new" ? "new" : requestDialog.id}
        request={requestDialog === "new" ? null : requestDialog}
        initial={requestDraft(requestDialog === "new" ? null : requestDialog)}
        requesterOptions={[
          ...activeRequesters.map((person) => ({ id: person.id, name: person.name })),
          ...(requestDialog !== "new" && !requestDialog.requesterId
            ? []
            : requestDialog !== "new" && !activeRequesters.some((person) => person.id === requestDialog.requesterId)
              ? [{
                  id: requestDialog.requesterId,
                  name: data.requesters.find((person) => person.id === requestDialog.requesterId)?.name ?? "Unknown requester",
                  inactive: true,
                }]
              : []),
        ]}
        staffOptions={[
          ...activeStaff.map((person) => ({ id: person.id, name: person.name })),
          ...(requestDialog !== "new"
            ? requestDialog.assigneeIds.flatMap((id) => {
                const person = data.staff.find((staff) => staff.id === id);
                return person && !person.isActive
                  ? [{ id: person.id, name: person.name, inactive: true }]
                  : [];
              })
            : []),
        ]}
        subcategories={data.subcategories}
        onCancel={() => setRequestDialog(null)}
        onSubmit={(draft) => saveRequest(draft, requestDialog === "new" ? null : requestDialog)} />}

      {directoryDialog && <DirectoryForm key={`${directoryDialog.kind}-${directoryDialog.id ?? "new"}`}
        title={`${directoryDialog.id ? "Edit" : "Add"} ${directoryDialog.kind === "staff" ? "staff member" : "requester"}`}
        entry={directoryDialog.id ? (() => {
          const item = directoryDialog.kind === "staff"
            ? data.staff.find((entry) => entry.id === directoryDialog.id)
            : data.requesters.find((entry) => entry.id === directoryDialog.id);
          return item ? { name: item.name, email: item.email } : null;
        })() : null}
        existingEmails={(directoryDialog.kind === "staff" ? data.staff : data.requesters)
          .filter((entry) => entry.id !== directoryDialog.id)
          .map((entry) => entry.email)}
        onCancel={() => setDirectoryDialog(null)}
        onSave={async (draft) => {
          const input = { name: draft.name.trim(), email: draft.email.trim() };
          const command: OperationCommand = directoryDialog.kind === "staff"
            ? directoryDialog.id
              ? { type: "updateStaff", staffId: directoryDialog.id, input }
              : { type: "createStaff", input }
            : directoryDialog.id
              ? { type: "updateRequester", requesterId: directoryDialog.id, input }
              : { type: "createRequester", input };
          const succeeded = await run(command);
          if (succeeded) setDirectoryDialog(null);
          return succeeded;
        }} />}

      {subcategoryDialog && <Modal title={subcategoryDialog.id ? "Edit subcategory" : "Add subcategory"} onClose={() => setSubcategoryDialog(null)}>
        <form className="form-stack"         onSubmit={async (event) => {
          event.preventDefault();
          if (!subcategoryDialog.name.trim()) {
            setSubcategoryError("Enter a subcategory name.");
            return;
          }
          if (data.subcategories.some((item) =>
            item.id !== subcategoryDialog.id &&
            item.parentCategoryId === subcategoryDialog.categoryId &&
            item.name.toLocaleLowerCase() === subcategoryDialog.name.trim().toLocaleLowerCase())) {
            setSubcategoryError("This name already exists in the selected category.");
            return;
          }
          setSubcategoryError("");
          const command: OperationCommand = subcategoryDialog.id
            ? { type: "updateSubcategory", subcategoryId: subcategoryDialog.id, input: { name: subcategoryDialog.name.trim() } }
            : { type: "createSubcategory", parentCategoryId: subcategoryDialog.categoryId, name: subcategoryDialog.name.trim() };
          if (await run(command)) setSubcategoryDialog(null);
        }} noValidate>
          <label className="form-control"><span>Name <b aria-hidden="true">*</b></span><input autoFocus className={fieldClass(subcategoryError)} value={subcategoryDialog.name} maxLength={100} aria-invalid={Boolean(subcategoryError)} onChange={(event) => { setSubcategoryDialog({ ...subcategoryDialog, name: event.target.value }); setSubcategoryError(""); }} />{subcategoryError && <small className="field-error">{subcategoryError}</small>}</label>
          <label className="form-control"><span>Parent category</span><select className="field" disabled={Boolean(subcategoryDialog.id && data.requests.some((request) => request.subcategoryId === subcategoryDialog.id))} value={subcategoryDialog.categoryId} onChange={(event) => setSubcategoryDialog({ ...subcategoryDialog, categoryId: event.target.value as ParentCategoryId })}>{PARENT_CATEGORY_DEFINITIONS.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
          <div className="modal-actions"><button type="button" className="button button-quiet" onClick={() => setSubcategoryDialog(null)}>Cancel</button><button type="submit" className="button button-primary">{subcategoryDialog.id ? "Save changes" : "Create subcategory"}</button></div>
        </form>
      </Modal>}

      {confirm && <Modal title={confirm.title} onClose={() => setConfirm(null)}>
        <p className="confirm-copy">{confirm.message}</p><div className="modal-actions"><button type="button" className="button button-quiet" onClick={() => setConfirm(null)}>Cancel</button><button type="button" className="button button-danger" disabled={workflow.pending} onClick={async () => { if (await confirm.run()) setConfirm(null); }}>Confirm</button></div>
      </Modal>}
    </main>
  );
}

function StatusBadge({ status, archived }: { status: Status; archived: boolean }) {
  return <span className={`status-badge status-${status.toLowerCase().replaceAll(" ", "-")}${archived ? " status-archived" : ""}`}><i />{archived ? "Archived" : status}</span>;
}

function RequestDetail({
  request,
  data,
  actorId,
  onClose,
  onEdit,
  onStatus,
  onAssign,
  onUnassign,
  onReorder,
  onNote,
  note,
  setNote,
  completionReason,
  setCompletionReason,
  onComplete,
  reopenReason,
  setReopenReason,
  onReopen,
  onArchive,
  onRestore,
  onDelete,
}: {
  request: Request;
  data: NonNullable<ReturnType<typeof useWorkflow>["data"]>;
  actorId?: string;
  onClose: () => void;
  onEdit: () => void;
  onStatus: (status: Status) => Promise<boolean>;
  onAssign: (staffId: string) => Promise<boolean>;
  onUnassign: (staffId: string) => Promise<boolean>;
  onReorder: (ids: string[]) => Promise<boolean>;
  onNote: (note: string) => Promise<boolean>;
  note: string;
  setNote: (note: string) => void;
  completionReason: string;
  setCompletionReason: (reason: string) => void;
  onComplete: () => Promise<boolean>;
  reopenReason: string;
  setReopenReason: (reason: string) => void;
  onReopen: () => Promise<boolean>;
  onArchive: () => void;
  onRestore: () => void;
  onDelete: () => void;
}) {
  const [assignId, setAssignId] = useState("");
  const [noteError, setNoteError] = useState("");
  const [reasonError, setReasonError] = useState("");
  const [completionError, setCompletionError] = useState("");
  const requester = data.requesters.find((person) => person.id === request.requesterId);
  const allowedStatuses = getAvailableTransitions(request);
  const assignees = request.assigneeIds.map((id) => data.staff.find((person) => person.id === id)).filter((item): item is NonNullable<typeof item> => Boolean(item));
  const availableStaff = data.staff.filter((person) => person.isActive && !request.assigneeIds.includes(person.id));
  const onNoteSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!note.trim()) { setNoteError("Write a note before adding it."); return; }
    setNoteError("");
    if (await onNote(note.trim())) setNote("");
  };
  const onReopenSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!reopenReason.trim()) { setReasonError("Add a reason for reopening this request."); return; }
    setReasonError("");
    if (await onReopen()) setReopenReason("");
  };

  return <aside className="detail-panel" aria-label={`Details for ${request.title}`}>
    <div className="detail-topline"><span className="detail-label">REQUEST DETAILS</span><button type="button" className="icon-button" aria-label="Close request details" onClick={onClose}><X size={17} /></button></div>
    <div className="detail-title"><span className="request-id">{requestLabel(request.id)}</span><h2>{request.title}</h2><div className="detail-badges"><StatusBadge status={request.status} archived={Boolean(request.archivedAt)} /><span className={`priority priority-${getPriority(request.urgencyScore).toLowerCase()}`}><i />{getPriority(request.urgencyScore)} · {request.urgencyScore}/100</span></div></div>
    <div className="detail-actions"><button className="button button-quiet button-small" type="button" onClick={onEdit}><Pencil size={14} /> Edit</button>
      {request.archivedAt ? <button className="button button-quiet button-small" type="button" onClick={onRestore}><RotateCcw size={14} /> Restore</button> : <button className="button button-quiet button-small" type="button" onClick={onArchive}><Archive size={14} /> Archive</button>}
      <button className="icon-button danger-hover" type="button" aria-label="Delete request" onClick={onDelete}><Trash2 size={15} /></button></div>
    <div className="detail-scroll">
      <section className="detail-section"><h3>Request information</h3><p className="request-description">{request.description}</p>
        <div className="info-grid"><div><span>Requester</span><strong>{requester?.name ?? "Unknown requester"}</strong><small>{requester?.email}</small></div><div><span>Category</span><strong>{categoryName(request.categoryId)}</strong><small>{data.subcategories.find((item) => item.id === request.subcategoryId)?.name ?? "No subcategory"}</small></div><div><span>Created</span><strong>{dateLabel(request.createdAt)}</strong></div><div><span>Urgency score</span><strong>{request.urgencyScore} / 100</strong></div></div>
      </section>
      <section className="detail-section"><div className="section-title-row"><h3>Workflow</h3></div>
        <label className="form-control compact-control"><span>Status</span><select className="field" value={request.status} disabled={Boolean(request.archivedAt) || request.status === "Completed" || allowedStatuses.length === 0} onChange={(event) => onStatus(event.target.value as Status)}>
          <option value={request.status}>{request.status}</option>{allowedStatuses.map((status) => <option key={status} value={status}>{status}</option>)}
        </select></label>
        {request.status === "In Progress" && !request.archivedAt && <form className="reason-form" onSubmit={async (event) => {
          event.preventDefault();
          if (!completionReason.trim()) { setCompletionError("Add a short completion note."); return; }
          setCompletionError("");
          if (await onComplete()) setCompletionReason("");
        }} noValidate><label className="form-control"><span>Completion note</span><textarea rows={2} className={fieldClass(completionError)} value={completionReason} aria-invalid={Boolean(completionError)} placeholder="Summarize what was completed…" onChange={(event) => { setCompletionReason(event.target.value); setCompletionError(""); }} />{completionError && <small className="field-error">{completionError}</small>}</label><button className="button button-primary button-small" type="submit"><Check size={14} /> Complete request</button></form>}
        {request.status === "Completed" && !request.archivedAt && <form className="reason-form" onSubmit={onReopenSubmit} noValidate><label className="form-control"><span>Reopen reason</span><textarea rows={2} className={fieldClass(reasonError)} value={reopenReason} aria-invalid={Boolean(reasonError)} placeholder="What needs more attention?" onChange={(event) => { setReopenReason(event.target.value); setReasonError(""); }} />{reasonError && <small className="field-error">{reasonError}</small>}</label><button className="button button-quiet button-small" type="submit"><RotateCcw size={14} /> Reopen request</button></form>}
      </section>
      <section className="detail-section"><div className="section-title-row"><h3>Assignees</h3><span className="count-pill">{assignees.length}</span></div>
        {assignees.length ? <ol className="assignee-list">{assignees.map((person, index) => <li key={person.id}><span className="assignee-rank">{index + 1}</span><span className="mini-avatar">{person.name.slice(0, 1)}</span><span className="assignee-name"><strong>{person.name}</strong><small>{person.isActive ? "Active staff" : "Inactive staff"}</small></span><div className="assignee-controls"><button className="icon-button" type="button" aria-label={`Move ${person.name} up`} disabled={index === 0} onClick={() => { const ids = [...request.assigneeIds]; [ids[index - 1], ids[index]] = [ids[index], ids[index - 1]]; onReorder(ids); }}><ArrowUp size={14} /></button><button className="icon-button" type="button" aria-label={`Move ${person.name} down`} disabled={index === assignees.length - 1} onClick={() => { const ids = [...request.assigneeIds]; [ids[index + 1], ids[index]] = [ids[index], ids[index + 1]]; onReorder(ids); }}><ArrowDown size={14} /></button><button className="icon-button danger-hover" type="button" aria-label={`Unassign ${person.name}`} disabled={assignees.length === 1 && request.status !== "New" && request.status !== "Assigned"} onClick={() => onUnassign(person.id)}><X size={14} /></button></div></li>)}</ol> : <p className="muted-copy">No staff assigned yet.</p>}
        {!request.archivedAt && availableStaff.length > 0 && <div className="assign-row"><label className="sr-only" htmlFor="assign-staff">Assign staff member</label><select className="field" id="assign-staff" value={assignId} onChange={(event) => setAssignId(event.target.value)}><option value="">Choose staff member</option>{availableStaff.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select><button className="button button-quiet button-small" type="button" disabled={!assignId} onClick={async () => { if (await onAssign(assignId)) setAssignId(""); }}><Plus size={14} /> Assign</button></div>}
      </section>
      {!request.archivedAt && request.status !== "Completed" && <section className="detail-section"><h3>Add progress note</h3><form className="note-form" onSubmit={onNoteSubmit} noValidate><label className="sr-only" htmlFor="progress-note">Progress note</label><textarea id="progress-note" rows={3} className={fieldClass(noteError)} value={note} placeholder="Share an update with the team…" aria-invalid={Boolean(noteError)} onChange={(event) => { setNote(event.target.value); setNoteError(""); }} />{noteError && <small className="field-error">{noteError}</small>}<div className="note-footer"><span>{actorId ? `Posting as ${data.staff.find((person) => person.id === actorId)?.name ?? "staff"}` : "Posting as workspace admin"}</span><button type="submit" className="button button-primary button-small"><Plus size={14} /> Add note</button></div></form></section>}
      <ActivityTimeline activities={request.activities} staff={data.staff} />
    </div>
  </aside>;
}
