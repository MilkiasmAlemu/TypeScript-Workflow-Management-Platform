import type {
  Activity,
  AppData,
  ParentCategory,
  Request,
  Requester,
  Staff,
  Status,
  Subcategory,
} from "@/types/domain";

type Row = Record<string, unknown>;

function text(value: unknown): string {
  if (typeof value !== "string") throw new Error("Database returned a non-text value.");
  return value;
}

function timestamp(value: unknown): string {
  const date = value instanceof Date ? value : new Date(text(value));
  if (!Number.isFinite(date.getTime())) throw new Error("Database returned an invalid timestamp.");
  return date.toISOString();
}

function optionalTimestamp(value: unknown): string | undefined {
  return value === null || value === undefined ? undefined : timestamp(value);
}

const STATUSES: readonly Status[] = [
  "New",
  "Assigned",
  "In Progress",
  "Waiting",
  "Completed",
];
const REGULAR_ACTIVITY_TYPES = [
  "created",
  "edited",
  "progress_note",
  "assigned",
  "unassigned",
  "assignees_reordered",
  "archived",
  "restored",
] as const;

export function mapWorkspaceRows(input: {
  categories: Row[];
  subcategories: Row[];
  staff: Row[];
  requesters: Row[];
  requests: Row[];
  assignees: Row[];
  activities: Row[];
}): AppData {
  const categories: ParentCategory[] = input.categories.map((row) => ({
    id: text(row.id) as ParentCategory["id"],
    name: text(row.name) as ParentCategory["name"],
  }));
  const subcategories: Subcategory[] = input.subcategories.map((row) => ({
    id: text(row.id),
    parentCategoryId: text(row.parent_category_id) as Subcategory["parentCategoryId"],
    name: text(row.name),
    createdAt: timestamp(row.created_at),
    updatedAt: timestamp(row.updated_at),
  }));
  const staff: Staff[] = input.staff.map((row) => ({
    id: text(row.id),
    name: text(row.name),
    email: text(row.email),
    isActive: row.is_active === true,
    createdAt: timestamp(row.created_at),
    updatedAt: timestamp(row.updated_at),
  }));
  const requesters: Requester[] = input.requesters.map((row) => ({
    id: text(row.id),
    name: text(row.name),
    email: text(row.email),
    isActive: row.is_active === true,
    createdAt: timestamp(row.created_at),
    updatedAt: timestamp(row.updated_at),
  }));

  const assigneesByRequest = new Map<string, string[]>();
  for (const row of input.assignees) {
    const requestId = text(row.request_id);
    const assignees = assigneesByRequest.get(requestId) ?? [];
    assignees.push(text(row.staff_id));
    assigneesByRequest.set(requestId, assignees);
  }
  const activitiesByRequest = new Map<string, Activity[]>();
  for (const row of input.activities) {
    const requestId = text(row.request_id);
    const base = {
      id: text(row.id),
      requestId,
      createdAt: timestamp(row.created_at),
      ...(row.actor_staff_id === null || row.actor_staff_id === undefined
        ? {}
        : { actorStaffId: text(row.actor_staff_id) }),
      message: text(row.message),
    };
    const eventType = text(row.event_type);
    let activity: Activity;
    if (eventType === "status_changed" || eventType === "reopened") {
      const fromStatus = text(row.from_status);
      const toStatus = text(row.to_status);
      if (!STATUSES.includes(fromStatus as Status) || !STATUSES.includes(toStatus as Status)) {
        throw new Error("Database returned an invalid activity status transition.");
      }
      if (eventType === "reopened") {
        if (fromStatus !== "Completed" || toStatus !== "In Progress") {
          throw new Error("Database returned an invalid reopening activity.");
        }
        activity = { ...base, type: eventType, fromStatus: "Completed", toStatus: "In Progress" };
      } else {
        activity = {
          ...base,
          type: eventType,
          fromStatus: fromStatus as Status,
          toStatus: toStatus as Status,
        };
      }
    } else if (REGULAR_ACTIVITY_TYPES.includes(eventType as (typeof REGULAR_ACTIVITY_TYPES)[number])) {
      activity = {
        ...base,
        type: eventType as (typeof REGULAR_ACTIVITY_TYPES)[number],
      };
    } else {
      throw new Error("Database returned an invalid activity type.");
    }
    const activities = activitiesByRequest.get(requestId) ?? [];
    activities.push(activity);
    activitiesByRequest.set(requestId, activities);
  }

  const requests: Request[] = input.requests.map((row) => {
    const urgency = Number(row.urgency_score);
    if (!Number.isFinite(urgency)) throw new Error("Database returned an invalid urgency score.");
    if (typeof row.status !== "string" || !STATUSES.includes(row.status as Status)) {
      throw new Error("Database returned an invalid request status.");
    }
    const completedAt = optionalTimestamp(row.completed_at);
    const archivedAt = optionalTimestamp(row.archived_at);
    return {
      id: text(row.id),
      title: text(row.title),
      description: text(row.description),
      requesterId: text(row.requester_id),
      categoryId: text(row.category_id) as Request["categoryId"],
      ...(row.subcategory_id === null || row.subcategory_id === undefined
        ? {}
        : { subcategoryId: text(row.subcategory_id) }),
      assigneeIds: assigneesByRequest.get(text(row.id)) ?? [],
      status: row.status as Status,
      urgencyScore: urgency,
      createdAt: timestamp(row.created_at),
      updatedAt: timestamp(row.updated_at),
      ...(completedAt === undefined ? {} : { completedAt }),
      ...(archivedAt === undefined ? {} : { archivedAt }),
      ...(row.archived_by_staff_id === null || row.archived_by_staff_id === undefined
        ? {}
        : { archivedByStaffId: text(row.archived_by_staff_id) }),
      activities: activitiesByRequest.get(text(row.id)) ?? [],
    };
  });
  return { categories, subcategories, staff, requesters, requests };
}
